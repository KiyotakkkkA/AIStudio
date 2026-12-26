import { describe, expect, it } from "vitest";
import type { BrowserTab } from "@zvs/shared";
import { type MenuGroup, browserMenu, placeMenu, tabMenu } from "../../src/browser-ui/menus";
import { type ShortcutKey, shortcutCommand } from "../../src/browser-ui/shortcuts";
import {
  CLOSE_OTHER_TABS,
  CLOSE_RIGHT_TABS,
  COPY_ADDRESS,
  MUTE_TAB,
  PIN_TAB,
  RELOAD_TAB,
  REOPEN_TAB,
  UNMUTE_TAB,
  UNPIN_TAB,
} from "../../src/browser-ui/tabCopy";
import { PRINT_PAGE } from "../../src/browser-ui/toolbarCopy";

function tab(id: string, changes: Partial<BrowserTab> = {}): BrowserTab {
  return {
    id,
    title: id,
    url: `https://${id}.example/`,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    security: "https",
    pinned: false,
    muted: false,
    audible: false,
    zoom: 100,
    iconRevision: 0,
    ...changes,
  };
}

function item(groups: readonly MenuGroup[], label: string) {
  return groups.flat().find((entry) => entry.label === label);
}

describe("tabMenu", () => {
  it("acts on the clicked tab, not on the active one", () => {
    const groups = tabMenu([tab("a"), tab("b")], "b", false);
    expect(item(groups, PIN_TAB)?.action).toEqual({
      kind: "command",
      command: { action: "tabPin", id: "b", pinned: true },
    });
    expect(item(groups, COPY_ADDRESS)?.action).toEqual({
      kind: "copy",
      text: "https://b.example/",
    });
  });

  it("offers the opposite of the current pin and sound state", () => {
    const groups = tabMenu([tab("a", { pinned: true, muted: true })], "a", false);
    expect(item(groups, UNPIN_TAB)?.action).toMatchObject({ command: { pinned: false } });
    expect(item(groups, UNMUTE_TAB)?.action).toMatchObject({ command: { muted: false } });
    expect(item(groups, PIN_TAB)).toBeUndefined();
    expect(item(groups, MUTE_TAB)).toBeUndefined();
  });

  it("disables actions that have nothing to act on", () => {
    const tabs = [tab("a", { pinned: true }), tab("b"), tab("c", { url: "" })];
    const last = tabMenu(tabs, "c", false);
    expect(item(last, CLOSE_RIGHT_TABS)?.disabled).toBe(true);
    expect(item(last, CLOSE_OTHER_TABS)?.disabled).toBe(false);
    expect(item(last, RELOAD_TAB)?.disabled).toBe(true);
    expect(item(last, REOPEN_TAB)?.disabled).toBe(true);
    expect(item(tabMenu(tabs, "b", true), CLOSE_RIGHT_TABS)?.disabled).toBe(false);
    expect(item(tabMenu(tabs, "b", true), REOPEN_TAB)?.disabled).toBe(false);
    expect(item(tabMenu(tabs.slice(0, 2), "b", true), CLOSE_OTHER_TABS)?.disabled).toBe(true);
    expect(tabMenu(tabs, "gone", true)).toEqual([]);
  });
});

describe("browserMenu", () => {
  it("disables page actions on a blank tab", () => {
    const state = { activeId: "a", canReopen: false, bookmarked: false };
    expect(
      item(browserMenu({ ...state, tabs: [tab("a", { url: "" })] }), PRINT_PAGE)?.disabled,
    ).toBe(true);
    expect(item(browserMenu({ ...state, tabs: [tab("a")] }), PRINT_PAGE)?.disabled).toBe(false);
  });
});

describe("placeMenu", () => {
  it("keeps the menu inside the window", () => {
    const size = { width: 200, height: 300 };
    const viewport = { width: 1000, height: 600 };
    expect(placeMenu({ x: 100, y: 90 }, size, viewport)).toEqual({ x: 100, y: 90 });
    expect(placeMenu({ x: 990, y: 500 }, size, viewport)).toEqual({ x: 792, y: 292 });
    expect(placeMenu({ x: 50, y: 50 }, size, { width: 150, height: 200 })).toEqual({ x: 8, y: 8 });
  });
});

describe("shortcutCommand", () => {
  const state = { tabs: [tab("a"), tab("b"), tab("c")], activeId: "c" };
  const press = (code: string, modifiers: Partial<ShortcutKey> = {}) =>
    shortcutCommand({ code, ctrlKey: false, shiftKey: false, altKey: false, ...modifiers }, state);

  it("handles tabs by the physical key, whatever the layout", () => {
    expect(press("KeyT", { ctrlKey: true })).toEqual({ action: "new" });
    expect(press("KeyT", { ctrlKey: true, shiftKey: true })).toEqual({ action: "tabReopen" });
    expect(press("KeyW", { ctrlKey: true })).toEqual({ action: "close", id: "c" });
  });

  it("cycles through tabs and selects them by number", () => {
    expect(press("Tab", { ctrlKey: true })).toEqual({ action: "switch", id: "a" });
    expect(press("Tab", { ctrlKey: true, shiftKey: true })).toEqual({ action: "switch", id: "b" });
    expect(press("Digit2", { ctrlKey: true })).toEqual({ action: "switch", id: "b" });
    expect(press("Digit9", { ctrlKey: true })).toEqual({ action: "switch", id: "c" });
    expect(press("Digit7", { ctrlKey: true })).toBeNull();
  });

  it("covers navigation, zoom and the address bar", () => {
    expect(press("ArrowLeft", { altKey: true })).toEqual({ action: "back" });
    expect(press("F5")).toEqual({ action: "reload" });
    expect(press("KeyR", { ctrlKey: true, shiftKey: true })).toEqual({ action: "hardReload" });
    expect(press("Equal", { ctrlKey: true })).toEqual({ action: "zoom", step: "in" });
    expect(press("Digit0", { ctrlKey: true })).toEqual({ action: "zoom", step: "reset" });
    expect(press("KeyL", { ctrlKey: true })).toBe("focusAddress");
  });

  it("leaves typing and AltGr combinations alone", () => {
    expect(press("KeyT")).toBeNull();
    expect(press("Tab")).toBeNull();
    expect(press("KeyC", { ctrlKey: true })).toBeNull();
    expect(press("KeyD", { ctrlKey: true, altKey: true })).toBeNull();
  });
});
