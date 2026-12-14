import type { ChatToolCallDto } from "@zvs/shared";
import { PROCESS_TOOL_SHELL } from "./processCopy";
import { isBuiltinTool, toolTitle } from "./toolCallCopy";

function shellReason(call: ChatToolCallDto): string | null {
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
  title: string;
  activity: string | null;
  argumentsPreview: string | null;
} {
  if (!expanded) {
    const title = isBuiltinTool(call.key) ? toolTitle(call.key) : call.title?.trim() || call.key;
    const reason = shellReason(call);
    return { title, activity: reason === title ? null : reason, argumentsPreview: null };
  }

  const raw = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments);
  return {
    title: call.key,
    activity: null,
    argumentsPreview: raw.length > 80 ? `${raw.slice(0, 80)}…` : raw,
  };
}
