import { createContext, useContext } from "react";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiArrowExpand,
  mdiClose,
  mdiViewGridOutline,
  mdiWindowRestore,
  mdiPictureInPictureBottomRightOutline,
  mdiArrowExpandAll,
} from "@mdi/js";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import IconButton from "../../ui/atoms/buttons/IconButton";
import { ActionMenu, ActionMenuItem } from "../../ui/molecules/ActionMenu";
import type { Placement } from "./panelLayout";

export type Command = Placement["edge"] | "auto" | "fill" | "reset";
export const PanelContext = createContext<{
  current: Command;
  close: () => void;
  place: (command: Command) => void;
  menu: (open: boolean) => void;
} | null>(null);
const label = "Расположение панели";
const frame =
  "M4 2H20A2 2 0 0 1 22 4V20A2 2 0 0 1 20 22H4A2 2 0 0 1 2 20V4A2 2 0 0 1 4 2ZM4 4V20H20V4Z";
const edges = [
  ["left", "Закрепить слева", frame + "M6 6H11V18H6Z"],
  ["right", "Закрепить справа", frame + "M13 6H18V18H13Z"],
  ["top", "Закрепить сверху", frame + "M6 6H18V11H6Z"],
  ["bottom", "Закрепить снизу", frame + "M6 13H18V18H6Z"],
] as const;

export default function PanelControls() {
  const panel = useContext(PanelContext);
  if (!panel) return null;
  const { current, place } = panel;
  return (
    <>
      <Dropdown menuWidth={214} menuPlacement="bottom-right" onOpenChange={panel.menu}>
        <IconDropdownButton
          label={label}
          tooltip="bottom-right"
          size="sm"
          path={current === "fill" ? mdiWindowRestore : mdiArrowExpand}
        />
        <ActionMenu label={label}>
          <div className="px-2 pt-1 text-[11px] font-medium text-main-400">Закрепить у края</div>
          <Dropdown.Render>
            {({ close }) => (
              <div className="my-1 flex gap-1 border-b border-line px-1 pb-2">
                {edges.map(([edge, title, path]) => (
                  <IconButton
                    key={edge}
                    label={title}
                    tooltip="bottom-center"
                    iconSize={16}
                    path={path}
                    aria-pressed={current === edge}
                    toneClassName={
                      current === edge
                        ? "bg-accent-soft text-accent-light"
                        : "text-main-300 hover:bg-main-700 hover:text-main-50"
                    }
                    onClick={() => {
                      close();
                      place(edge);
                    }}
                  />
                ))}
              </div>
            )}
          </Dropdown.Render>
          <ActionMenuItem
            icon={current === "fill" ? mdiWindowRestore : mdiArrowExpandAll}
            onClick={() => place("fill")}
          >
            {current === "fill" ? "Восстановить" : "Развернуть"}
          </ActionMenuItem>
          <ActionMenuItem
            icon={mdiPictureInPictureBottomRightOutline}
            onClick={() => place(current === "float" ? "auto" : "float")}
          >
            {current === "float" ? "Вернуть в сетку" : "Поверх панелей"}
          </ActionMenuItem>
          <ActionMenuItem icon={mdiViewGridOutline} onClick={() => place("reset")}>
            Упорядочить все
          </ActionMenuItem>
        </ActionMenu>
      </Dropdown>
      <IconButton
        label="Закрыть панель"
        tooltip="bottom-right"
        path={mdiClose}
        iconSize={16}
        onClick={panel.close}
      />
    </>
  );
}
