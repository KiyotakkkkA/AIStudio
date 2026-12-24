import { ContextMenu } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiContentCopy, mdiMarker, mdiTextBoxEditOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useRef, useState, type ReactNode } from "react";
import { useStore } from "../../../stores/useStore";
import Icon from "../../../ui/atoms/Icon";
import { MENU_ITEM, MENU_PANEL } from "../../../ui/molecules/ActionMenu";
import { readSelection, type PdfSelection } from "./pdfSelection";
import type { Mark } from "../WorkshopStore";

function PdfSelectionMenu({
  children,
  editable,
  zoom,
  rotation,
}: {
  children: ReactNode;
  editable: WeakMap<Element, Mark>;
  zoom: number;
  rotation: number;
}) {
  const { workshop: w } = useStore();
  const [selection, setSelection] = useState<PdfSelection | null>(null);
  const rightDown = useRef<PdfSelection | null | undefined>(undefined);
  return (
    <ContextMenu>
      <ContextMenu.Trigger
        className="absolute inset-0 overflow-hidden"
        onPointerDown={(event) => {
          rightDown.current =
            event.button === 2
              ? readSelection(event.currentTarget, editable, zoom, rotation, {
                  x: event.clientX,
                  y: event.clientY,
                })
              : undefined;
        }}
        onContextMenu={(event) => {
          const picked =
            rightDown.current === undefined
              ? readSelection(event.currentTarget, editable, zoom, rotation, null)
              : rightDown.current;
          rightDown.current = undefined;
          if (!picked || w.busy) {
            event.preventDefault();
            return;
          }
          setSelection(picked);
        }}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Content
        aria-label="Выделенный текст"
        className={`w-56 ${MENU_PANEL}`}
        onMouseDown={(e) => e.preventDefault()}
      >
        <ContextMenu.Item
          className={MENU_ITEM}
          leftSlot={<Icon path={mdiTextBoxEditOutline} size={16} />}
          disabled={!selection?.fragments.length}
          onClick={() => {
            if (!selection) return;
            window.getSelection()?.removeAllRanges();
            w.editSelection(selection);
          }}
        >
          Изменить текст
        </ContextMenu.Item>
        <ContextMenu.Item
          className={MENU_ITEM}
          leftSlot={<Icon path={mdiMarker} size={16} />}
          onClick={() => {
            if (!selection || !w.page) return;
            window.getSelection()?.removeAllRanges();
            w.change({ marks: [...w.page.marks, ...selection.highlights] });
          }}
        >
          Изменить фон текста
        </ContextMenu.Item>
        <ContextMenu.Separator className="mx-2 my-1 h-px bg-line" />
        <ContextMenu.Item
          className={MENU_ITEM}
          leftSlot={<Icon path={mdiContentCopy} size={16} />}
          rightSlot={<span className="text-xs text-main-400">Ctrl+C</span>}
          onClick={() => {
            if (selection)
              void w.perform(async () => {
                await navigator.clipboard.writeText(selection.text);
                return "";
              }, "Не удалось скопировать текст.");
          }}
        >
          Копировать
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu>
  );
}
export default observer(PdfSelectionMenu);
