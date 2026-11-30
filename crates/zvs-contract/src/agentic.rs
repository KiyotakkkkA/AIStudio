use serde::{Deserialize, Serialize};

use crate::enums::wire_enum;
use crate::errors::AppError;
use crate::ids::StepId;
use crate::validate::{Validate, check};

pub const AGENTIC_STEP_TITLE_MAX: usize = 200;
pub const AGENTIC_SUMMARY_MAX: usize = 2000;
pub const AGENTIC_PLAN_MAX: usize = 50;

wire_enum!(AgenticPlanStepStatus {
    Queued => "queued",
    Running => "running",
    Done => "done",
    Failed => "failed",
});

fn check_title(field: &str, value: &str) -> Result<(), AppError> {
    check::trimmed_name(field, value, AGENTIC_STEP_TITLE_MAX)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgenticPlanStepDto {
    pub id: String,
    pub title: String,
    pub status: AgenticPlanStepStatus,
    pub step_ids: Vec<StepId>,
    #[serde(deserialize_with = "crate::wire::nullable")]
    pub summary: Option<String>,
}

impl Validate for AgenticPlanStepDto {
    fn validate(&self) -> Result<(), AppError> {
        check::non_empty("id", &self.id)?;
        check::max_len("id", &self.id, 16)?;
        check_title("title", &self.title)?;
        if let Some(summary) = &self.summary {
            check::max_len("summary", summary, AGENTIC_SUMMARY_MAX)?;
        }
        Ok(())
    }
}
