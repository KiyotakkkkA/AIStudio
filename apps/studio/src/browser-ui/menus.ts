import type { BrowserCommand, BrowserState, BrowserTab } from "@zvs/shared";
import {
  mdiClose,
  mdiCogOutline,
  mdiContentCopy,
  mdiContentDuplicate,
  mdiPinOffOutline,
  mdiPinOutline,
  mdiPlus,
  mdiPrinterOutline,
  mdiReload,
  mdiRestore,
  mdiStarOutline,
  mdiVolumeHigh,
  mdiVolumeOff,
} from "@mdi/js";
import {
  CLOSE_OTHER_TABS,
  CLOSE_RIGHT_TABS,
  CLOSE_TAB,
  COPY_ADDRESS,
  DUPLICATE_TAB,
  MUTE_TAB,
  NEW_TAB,
  NEW_TAB_RIGHT,
  PIN_TAB,
  RELOAD_TAB,
  REOPEN_TAB,
  UNMUTE_TAB,
  UNPIN_TAB,
} from "./tabCopy";
import { BOOKMARK_ADD, BOOKMARK_REMOVE } from "./bookmarkCopy";
import { BROWSER_SETTINGS, HARD_RELOAD, PRINT_PAGE } from "./toolbarCopy";

export type MenuAction =
  | { readonly kind: "command"; readonly command: BrowserCommand }
  | { readonly kind: "copy"; readonly text: string };

export interface MenuItem {
  readonly label: string;
  readonly icon?: string;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly action: MenuAction;
}

export type MenuGroup = readonly MenuItem[];

function command(value: BrowserCommand): MenuAction {
  return { kind: "command", command: value };
}

export function tabMenu(
  tabs: readonly BrowserTab[],
  id: string,
  canReopen: boolean,
): readonly MenuGroup[] {
  const index = tabs.findIndex((item) => item.id === id);
  const tab = tabs[index];
  if (tab === undefined) return [];
  const blank = tab.url.length === 0;
  const closable = (item: BrowserTab) => !item.pinned && item.id !== id;
  return [
    [
      { label: NEW_TAB_RIGHT, icon: mdiPlus, action: command({ action: "new", after: id }) },
      {
        label: RELOAD_TAB,
        icon: mdiReload,
        disabled: blank,
        action: command({ action: "tabReload", id }),
      },
      {
        label: DUPLICATE_TAB,
        icon: mdiContentDuplicate,
        action: command({ action: "tabDuplicate", id }),
      },
      {
        label: tab.pinned ? UNPIN_TAB : PIN_TAB,
        icon: tab.pinned ? mdiPinOffOutline : mdiPinOutline,
        action: command({ action: "tabPin", id, pinned: !tab.pinned }),
      },
      {
        label: tab.muted ? UNMUTE_TAB : MUTE_TAB,
        icon: tab.muted ? mdiVolumeHigh : mdiVolumeOff,
        action: command({ action: "tabMute", id, muted: !tab.muted }),
      },
      {
        label: COPY_ADDRESS,
        icon: mdiContentCopy,
        disabled: blank,
        action: { kind: "copy", text: tab.url },
      },
    ],
    [
      {
        label: CLOSE_TAB,
        icon: mdiClose,
        shortcut: "Ctrl+W",
        action: command({ action: "close", id }),
      },
      {
        label: CLOSE_OTHER_TABS,
        disabled: !tabs.some(closable),
        action: command({ action: "tabCloseOthers", id }),
      },
      {
        label: CLOSE_RIGHT_TABS,
        disabled: !tabs.slice(index + 1).some(closable),
        action: command({ action: "tabCloseRight", id }),
      },
      {
        label: REOPEN_TAB,
        icon: mdiRestore,
        shortcut: "Ctrl+Shift+T",
        disabled: !canReopen,
        action: command({ action: "tabReopen" }),
      },
    ],
  ];
}

export function browserMenu(
  state: Pick<BrowserState, "tabs" | "activeId" | "canReopen" | "bookmarked">,
): readonly MenuGroup[] {
  const blank = !state.tabs.find((tab) => tab.id === state.activeId)?.url;
  return [
    [
      { label: NEW_TAB, icon: mdiPlus, shortcut: "Ctrl+T", action: command({ action: "new" }) },
      {
        label: REOPEN_TAB,
        icon: mdiRestore,
        shortcut: "Ctrl+Shift+T",
        disabled: !state.canReopen,
        action: command({ action: "tabReopen" }),
      },
    ],
    [
      {
        label: state.bookmarked ? BOOKMARK_REMOVE : BOOKMARK_ADD,
        icon: mdiStarOutline,
        shortcut: "Ctrl+D",
        disabled: blank,
        action: command({ action: "bookmarkToggle" }),
      },
      {
        label: HARD_RELOAD,
        icon: mdiReload,
        shortcut: "Ctrl+Shift+R",
        disabled: blank,
        action: command({ action: "hardReload" }),
      },
      {
        label: PRINT_PAGE,
        icon: mdiPrinterOutline,
        shortcut: "Ctrl+P",
        disabled: blank,
        action: command({ action: "print" }),
      },
    ],
    [{ label: BROWSER_SETTINGS, icon: mdiCogOutline, action: command({ action: "settings" }) }],
  ];
}

export interface MenuPoint {
  readonly x: number;
  readonly y: number;
}

export function placeMenu(
  point: MenuPoint,
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  margin = 8,
): MenuPoint {
  const fit = (start: number, length: number, limit: number) =>
    Math.max(margin, Math.min(start, limit - length - margin));
  return {
    x: fit(point.x, size.width, viewport.width),
    y: fit(point.y, size.height, viewport.height),
  };
}
