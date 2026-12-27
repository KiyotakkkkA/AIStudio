import { type MouseEvent, type ReactNode } from "react";
import { ContextMenu, Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiDotsVertical } from "@mdi/js";
import Icon from "../atoms/Icon";
import IconDropdownButton from "../atoms/buttons/IconDropdownButton";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
  ActionSubmenu,
  MENU_DANGER,
  MENU_ITEM,
  MENU_PANEL,
  MENU_WIDTH,
} from "./ActionMenu";

export interface RowMenuAction {
  readonly key: string;
  readonly icon: string;
  readonly label: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly run: () => void;
}

export interface RowMenuGroup {
  readonly key: string;
  readonly icon: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly items: readonly RowMenuAction[];
}

export interface RowMenuSeparator {
  readonly key: string;
  readonly separator: true;
}

export type RowMenuEntry = RowMenuAction | RowMenuGroup | RowMenuSeparator;

const CONTEXT_PANEL = `w-56 ${MENU_PANEL}`;

function stop(event: MouseEvent) {
  event.stopPropagation();
}

function closeDropdowns() {
  for (const menu of document.querySelectorAll<HTMLElement>('[popover="auto"]'))
    if (menu.matches(":popover-open")) menu.hidePopover();
}

function closeContextMenus() {
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
}

function DropdownEntry({ entry }: { readonly entry: RowMenuEntry }) {
  if ("separator" in entry) return <ActionMenuSeparator />;
  if ("items" in entry)
    return (
      <ActionSubmenu icon={entry.icon} label={entry.label} disabled={entry.disabled ?? false}>
        {entry.items.map((item) => (
          <DropdownEntry key={item.key} entry={item} />
        ))}
      </ActionSubmenu>
    );
  return (
    <ActionMenuItem
      icon={entry.icon}
      danger={entry.danger ?? false}
      disabled={entry.disabled ?? false}
      onClick={entry.run}
    >
      {entry.label}
    </ActionMenuItem>
  );
}

function ContextEntry({ entry }: { readonly entry: RowMenuEntry }) {
  if ("separator" in entry) return <ContextMenu.Separator className="mx-2 my-1 h-px bg-line" />;
  if ("items" in entry)
    return (
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger
          className={MENU_ITEM}
          leftSlot={<Icon path={entry.icon} size={16} />}
          disabled={entry.disabled ?? false}
        >
          {entry.label}
        </ContextMenu.SubTrigger>
        <ContextMenu.SubContent aria-label={entry.label} className={CONTEXT_PANEL}>
          {entry.items.map((item) => (
            <ContextEntry key={item.key} entry={item} />
          ))}
        </ContextMenu.SubContent>
      </ContextMenu.Sub>
    );
  const Item = entry.danger === true ? ContextMenu.ItemDanger : ContextMenu.Item;
  return (
    <Item
      className={entry.danger === true ? MENU_DANGER : MENU_ITEM}
      leftSlot={<Icon path={entry.icon} size={16} />}
      disabled={entry.disabled ?? false}
      onClick={entry.run}
    >
      {entry.label}
    </Item>
  );
}

export default function RowMenu({
  label,
  tooltip,
  buttonLabel = tooltip,
  entries,
  className,
  children,
}: {
  readonly label: string;
  readonly tooltip: string;
  readonly buttonLabel?: string;
  readonly entries: readonly RowMenuEntry[];
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <ContextMenu>
      <ContextMenu.Trigger className={className} onContextMenu={closeDropdowns}>
        {children}
        <div className="flex flex-none" onClick={stop}>
          <Dropdown
            menuWidth={MENU_WIDTH}
            menuPlacement="bottom-right"
            onOpenChange={(open) => {
              if (open) closeContextMenus();
            }}
          >
            <IconDropdownButton
              aria-label={buttonLabel}
              label={tooltip}
              tooltip="right-center"
              path={mdiDotsVertical}
              size="xs"
              className="invisible group-focus-within:visible group-hover:visible"
            />
            <ActionMenu label={label}>
              {entries.map((entry) => (
                <DropdownEntry key={entry.key} entry={entry} />
              ))}
            </ActionMenu>
          </Dropdown>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Content aria-label={label} className={CONTEXT_PANEL} onClick={stop}>
        {entries.map((entry) => (
          <ContextEntry key={entry.key} entry={entry} />
        ))}
      </ContextMenu.Content>
    </ContextMenu>
  );
}
