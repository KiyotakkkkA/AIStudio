import type { ChatToolCallDto } from "@zvs/shared";
import { PROCESS_TOOL_SHELL } from "./processCopy";

export function toolCallSummary(call: ChatToolCallDto, expanded = false): string {
  if (!expanded) {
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
  }

  const raw = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments);
  return raw.length > 80 ? `${raw.slice(0, 80)}…` : raw;
}
