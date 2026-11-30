use serde_json::Value;
use zvs_contract::agentic::{AGENTIC_STEP_TITLE_MAX, AGENTIC_SUMMARY_MAX};
use zvs_contract::validate::{js_slice, js_trim};
use zvs_contract::{AGENTIC_PLAN_MAX, AgenticPlanStepDto, AgenticPlanStepStatus};

pub const PLAN_DESCRIPTION: &str = "Set or revise the plan: an ordered list of steps not yet done. Completed steps are kept, the rest are replaced by this list, and the first step becomes the current one.";
pub const COMPLETE_DESCRIPTION: &str = "Mark the current plan step as done and move to the next one. summary — one line about the step's outcome.";
pub const NO_STEP_RUNNING: &str = "No plan step is in progress. Call update_plan first.";
pub const PLAN_EMPTY: &str = "The plan must list at least one step that is not yet done.";
pub const REPEAT_LIMIT: u32 = 3;
pub const REVISION_LIMIT: u32 = 4;

pub type Plan = Vec<AgenticPlanStepDto>;

fn title(text: &str) -> Option<String> {
    let trimmed = js_trim(text);
    (!trimmed.is_empty()).then(|| js_slice(trimmed, AGENTIC_STEP_TITLE_MAX).to_owned())
}

pub fn summary(text: &str) -> Option<String> {
    let trimmed = js_trim(text);
    (!trimmed.is_empty()).then(|| js_slice(trimmed, AGENTIC_SUMMARY_MAX).to_owned())
}

fn next_number(plan: &Plan) -> u64 {
    plan.iter()
        .filter_map(|step| step.id.strip_prefix('p')?.parse::<u64>().ok())
        .max()
        .unwrap_or(0)
        + 1
}

fn fresh(id: String, title: String) -> AgenticPlanStepDto {
    AgenticPlanStepDto {
        id,
        title,
        status: AgenticPlanStepStatus::Queued,
        step_ids: Vec::new(),
        summary: None,
    }
}

const fn settled(step: &AgenticPlanStepDto) -> bool {
    matches!(
        step.status,
        AgenticPlanStepStatus::Done | AgenticPlanStepStatus::Failed
    )
}

pub fn current(plan: &mut Plan) -> Option<&mut AgenticPlanStepDto> {
    let index = plan
        .iter()
        .position(|step| step.status == AgenticPlanStepStatus::Running)
        .or_else(|| {
            plan.iter()
                .position(|step| step.status == AgenticPlanStepStatus::Queued)
        })?;
    let step = &mut plan[index];
    step.status = AgenticPlanStepStatus::Running;
    Some(step)
}

pub fn propose(plan: &mut Plan, titles: &[String]) -> usize {
    let mut number = next_number(plan);
    let (kept, open): (Plan, Plan) = plan.drain(..).partition(settled);
    let mut reusable = open;
    let mut next = kept;
    for text in titles {
        if next.len() >= AGENTIC_PLAN_MAX {
            break;
        }
        let Some(text) = title(text) else {
            continue;
        };
        let step = match reusable.iter().position(|step| step.title == text) {
            Some(index) => {
                let mut step = reusable.remove(index);
                step.status = AgenticPlanStepStatus::Queued;
                step
            }
            None => {
                let step = fresh(format!("p{number}"), text);
                number += 1;
                step
            }
        };
        next.push(step);
    }
    *plan = next;
    current(plan);
    plan.iter().filter(|step| !settled(step)).count()
}

pub fn complete(plan: &mut Plan, text: &str) -> Option<String> {
    let step = plan
        .iter_mut()
        .find(|step| step.status == AgenticPlanStepStatus::Running)?;
    step.status = AgenticPlanStepStatus::Done;
    step.summary = summary(text);
    let done = step.title.clone();
    current(plan);
    Some(done)
}

pub fn finish(plan: &mut Plan) {
    for step in plan.iter_mut() {
        if step.status == AgenticPlanStepStatus::Running {
            step.status = AgenticPlanStepStatus::Done;
        }
    }
}

pub fn describe(plan: &Plan) -> String {
    if plan.is_empty() {
        return "(no plan yet)".to_owned();
    }
    plan.iter()
        .enumerate()
        .map(|(index, step)| format!("{}. [{}] {}", index + 1, step.status.as_str(), step.title))
        .collect::<Vec<_>>()
        .join("\n")
}

#[derive(Debug, Default)]
pub struct LoopGuard {
    last: Option<String>,
    repeats: u32,
    revisions: u32,
}

impl LoopGuard {
    pub fn round(&mut self, signature: String) -> bool {
        if self.last.as_ref() == Some(&signature) {
            self.repeats += 1;
        } else {
            self.last = Some(signature);
            self.repeats = 1;
        }
        self.repeats >= REPEAT_LIMIT
    }

    pub fn revised(&mut self) -> bool {
        self.revisions += 1;
        self.revisions >= REVISION_LIMIT
    }

    pub fn progressed(&mut self) {
        self.revisions = 0;
    }
}

pub fn signature(calls: &[(String, String)]) -> String {
    calls
        .iter()
        .map(|(name, arguments)| {
            let normalised = serde_json::from_str::<Value>(arguments)
                .map_or_else(|_| arguments.trim().to_owned(), |value| value.to_string());
            format!("{name}:{normalised}")
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn titles(plan: &Plan) -> Vec<(&str, &str)> {
        plan.iter()
            .map(|step| (step.title.as_str(), step.status.as_str()))
            .collect()
    }

    fn strings(items: &[&str]) -> Vec<String> {
        items.iter().map(|item| (*item).to_owned()).collect()
    }

    #[test]
    fn a_proposal_starts_the_first_step_and_a_revision_keeps_finished_ones() {
        let mut plan = Plan::new();
        assert_eq!(propose(&mut plan, &strings(&["Прочитать", "Написать"])), 2);
        assert_eq!(
            titles(&plan),
            [("Прочитать", "running"), ("Написать", "queued")]
        );
        assert_eq!(
            complete(&mut plan, "  прочитано  ").as_deref(),
            Some("Прочитать")
        );
        assert_eq!(plan[0].summary.as_deref(), Some("прочитано"));
        let written = plan[1].id.clone();
        propose(&mut plan, &strings(&["Проверить", "Написать", " "]));
        assert_eq!(
            titles(&plan),
            [
                ("Прочитать", "done"),
                ("Проверить", "running"),
                ("Написать", "queued")
            ]
        );
        assert_eq!(plan[2].id, written);
        assert_eq!(plan[1].id, "p3");
    }

    #[test]
    fn the_guard_trips_on_repeated_rounds_and_endless_revisions() {
        let mut guard = LoopGuard::default();
        let same = signature(&[("fs__read".to_owned(), r#"{ "path": "a" }"#.to_owned())]);
        let spaced = signature(&[("fs__read".to_owned(), r#"{"path":"a"}"#.to_owned())]);
        assert_eq!(same, spaced);
        assert!(!guard.round(same.clone()));
        assert!(!guard.round(same.clone()));
        assert!(guard.round(same));
        let mut guard = LoopGuard::default();
        assert!(!guard.revised());
        assert!(!guard.revised());
        guard.progressed();
        for _ in 1..REVISION_LIMIT {
            assert!(!guard.revised());
        }
        assert!(guard.revised());
    }
}
