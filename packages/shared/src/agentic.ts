import { z } from "zod";
import { StepId } from "./primitives/branded.js";

export const AGENTIC_STEP_TITLE_MAX = 200;
export const AGENTIC_SUMMARY_MAX = 2000;
export const AGENTIC_PLAN_MAX = 50;

const trimmed = (max: number) =>
  z
    .string()
    .refine((value) => value.trim().length > 0)
    .refine((value) => value.trim().length <= max);

const PlanStepId = z.string().min(1).max(16);

export const AgenticPlanStepStatus = z.enum(["queued", "running", "done", "failed"]);
export type AgenticPlanStepStatus = z.infer<typeof AgenticPlanStepStatus>;

export const AgenticPlanStepDto = z.object({
  id: PlanStepId,
  title: trimmed(AGENTIC_STEP_TITLE_MAX),
  status: AgenticPlanStepStatus,
  stepIds: z.array(StepId),
  summary: z.string().max(AGENTIC_SUMMARY_MAX).nullable(),
});
export type AgenticPlanStepDto = z.infer<typeof AgenticPlanStepDto>;
