import { PdfTooltip } from "./PdfTooltip";
import Button from "../../../ui/atoms/buttons/Button";
import { useContext, useLayoutEffect, useRef } from "react";
import { mdiCheck, mdiClose } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useStore } from "../../../stores/useStore";
import Icon from "../../../ui/atoms/Icon";
import IconButton from "../../../ui/atoms/buttons/IconButton";

import type { TextDraft } from "../WorkshopStore";
import { textBox } from "./pdfText";

function PdfTextEditor({ mark, zoom }: { mark: TextDraft; zoom: number }) {
  const tooltip = useContext(PdfTooltip);
  const { workshop: w } = useStore();
  const anchor = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const boxes = mark.selection?.highlights.map(({ points }) => {
    const [start, end] = points;
    return {
      left: start!.x * zoom,
      top: start!.y * zoom,
      width: (end!.x - start!.x) * zoom,
      height: (end!.y - start!.y) * zoom,
    };
  }) ?? [textBox(mark, zoom)];
  const box = boxes.reduce((a, b) => {
    const left = Math.min(a.left, b.left),
      top = Math.min(a.top, b.top);
    return {
      left,
      top,
      width: Math.max(a.left + a.width, b.left + b.width) - left,
      height: Math.max(a.top + a.height, b.top + b.height) - top,
    };
  });
  const multiple = (mark.selection?.fragments.length ?? 1) > 1;
  useLayoutEffect(() => {
    const target = anchor.current,
      editor = panel.current,
      area = target?.closest("[data-pdf-scroll]");
    if (!target || !editor || !area) return;
    function dismiss(e: PointerEvent) {
      if (e.target instanceof Node && !editor?.contains(e.target)) w.selectText(null);
    }
    const place = () => {
      const bounds = area.getBoundingClientRect(),
        rect = target.getBoundingClientRect();
      const width = Math.min(multiple ? 640 : 500, bounds.width - 32);
      editor.style.width = width + "px";
      const left = Math.max(bounds.left + 8, Math.min(rect.left, bounds.right - width - 20));
      const minTop = bounds.top + 8,
        maxTop = Math.max(minTop, bounds.bottom - editor.offsetHeight - 16);
      const above = rect.top - editor.offsetHeight - 10;
      const below = rect.bottom + 10;
      const top = Math.max(minTop, Math.min(maxTop, below <= maxTop ? below : above));
      editor.style.left = left - rect.left + "px";
      editor.style.top = top - rect.top + "px";
    };
    const resize = new ResizeObserver(place);
    resize.observe(area);
    resize.observe(target);
    resize.observe(editor);
    area.addEventListener("scroll", place);
    document.addEventListener("pointerdown", dismiss, true);
    place();
    const input = editor.querySelector("textarea");
    input?.focus({ preventScroll: true });
    input?.select();
    return () => {
      resize.disconnect();
      area.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", dismiss, true);
    };
  }, [w, mark.points, multiple]);
  return (
    <div ref={anchor} style={box} className="pointer-events-none absolute z-10">
      {boxes.map((rect, i) => (
        <span
          key={i}
          className="absolute rounded-xs bg-info/30 ring-1 ring-info"
          style={{ ...rect, left: rect.left - box.left, top: rect.top - box.top }}
        />
      ))}
      <div
        ref={panel}
        className="zvs-solid pointer-events-auto absolute flex flex-col gap-2 rounded-card border border-line bg-main-900 p-3 shadow-pop"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            w.selectText(null);
          }
          if (e.key === "Enter" && !e.shiftKey && e.target instanceof HTMLTextAreaElement) {
            e.preventDefault();
            w.applyText();
          }
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-main-100">
            {mark.tool === "text" ? "Добавить текст" : "Изменить выделенный текст"}
          </span>
          <IconButton
            tooltip={tooltip}
            path={mdiClose}
            label="Отменить (Esc)"
            onClick={() => w.selectText(null)}
          />
        </div>
        <textarea
          rows={multiple ? 5 : 2}
          className="zvs-scroll-area [field-sizing:content] max-h-[min(36vh,320px)] min-h-14 w-full resize-none rounded-control border border-line bg-main-850 px-3 py-2 text-sm leading-relaxed text-main-100 outline-none focus:border-accent-line focus:ring-0"
          aria-label="Текст на странице"
          placeholder="Введите текст"
          value={mark.text}
          onChange={(e) => w.updateText(e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-main-400">Shift + Enter — новая строка</span>
          <Button tone="ghost" onClick={() => w.selectText(null)}>
            Отмена
          </Button>
          <Button
            tone="primary"
            disabled={mark.tool === "text" && !mark.text.trim()}
            onClick={w.applyText}
          >
            <Icon path={mdiCheck} size={15} />
            Применить
          </Button>
        </div>
      </div>
    </div>
  );
}
export default observer(PdfTextEditor);
