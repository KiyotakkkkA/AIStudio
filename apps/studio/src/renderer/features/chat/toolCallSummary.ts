import type { ChatToolCallDto } from "@zvs/shared";
import { PROCESS_TOOL_SHELL } from "./processCopy";

function toolCallPurpose(call: ChatToolCallDto): string | null {
  const purpose = call.purpose?.trim();
  if (purpose) return purpose;

  const args = call.arguments;
  if (
    call.key === PROCESS_TOOL_SHELL &&
    typeof args === "object" &&
    args !== null &&
    !Array.isArray(args) &&
    typeof args.reason === "string" &&
    args.reason.trim()
  ) {
    return args.reason.trim();
  }
  return null;
}

export function toolCallSummary(
  call: ChatToolCallDto,
  expanded = false,
): {
  activity: string | null;
  argumentsPreview: string | null;
} {
  const purpose = expanded ? null : toolCallPurpose(call);
  if (purpose !== null) return { activity: purpose, argumentsPreview: null };

  const raw = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments);
  return {
    activity: null,
    argumentsPreview: raw.length > 80 ? `${raw.slice(0, 80)}…` : raw,
  };
}
