import type { BrowserCommand, BrowserState } from "@zvs/shared";

export interface ShortcutKey {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export type ShortcutResult = BrowserCommand | "focusAddress" | null;

function switchTo(state: Pick<BrowserState, "tabs">, index: number): ShortcutResult {
  const tab = state.tabs[index];
  return tab === undefined ? null : { action: "switch", id: tab.id };
}

export function shortcutCommand(
  event: ShortcutKey,
  state: Pick<BrowserState, "tabs" | "activeId">,
): ShortcutResult {
  const { code, ctrlKey: ctrl, shiftKey: shift, altKey: alt } = event;
  const count = state.tabs.length;
  const active = state.tabs.findIndex((tab) => tab.id === state.activeId);
  if (alt) {
    if (ctrl || shift) return null;
    if (code === "ArrowLeft") return { action: "back" };
    if (code === "ArrowRight") return { action: "forward" };
    return code === "KeyD" ? "focusAddress" : null;
  }
  if (!ctrl) {
    if (code === "F5") return { action: shift ? "hardReload" : "reload" };
    return code === "F6" && !shift ? "focusAddress" : null;
  }
  if (shift) {
    if (code === "KeyT") return { action: "tabReopen" };
    if (code === "KeyR") return { action: "hardReload" };
    if (code === "Tab" && count > 0) return switchTo(state, (active + count - 1) % count);
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1];
  if (digit !== undefined) return switchTo(state, digit === "9" ? count - 1 : Number(digit) - 1);
  switch (code) {
    case "KeyT":
      return { action: "new" };
    case "KeyW":
    case "F4":
      return state.activeId === null ? null : { action: "close", id: state.activeId };
    case "KeyR":
    case "F5":
      return { action: code === "F5" ? "hardReload" : "reload" };
    case "KeyL":
      return "focusAddress";
    case "KeyD":
      return { action: "bookmarkToggle" };
    case "KeyP":
      return { action: "print" };
    case "Equal":
    case "NumpadAdd":
      return { action: "zoom", step: "in" };
    case "Minus":
    case "NumpadSubtract":
      return { action: "zoom", step: "out" };
    case "Digit0":
    case "Numpad0":
      return { action: "zoom", step: "reset" };
    case "Tab":
    case "PageDown":
      return count > 0 ? switchTo(state, (active + 1) % count) : null;
    case "PageUp":
      return count > 0 ? switchTo(state, (active + count - 1) % count) : null;
    default:
      return null;
  }
}
