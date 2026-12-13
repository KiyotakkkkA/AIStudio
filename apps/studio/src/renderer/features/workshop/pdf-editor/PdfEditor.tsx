import { AnimatePresence } from "motion/react";
import { createPortal } from "react-dom";
import usePdfFullscreen from "./usePdfFullscreen";
import { printPages } from "./pdfPrint";
import "./pdfPrint.css";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import PdfPages from "./PdfPages";
import { PdfTooltip } from "./PdfTooltip";
import { useEffect, useState } from "react";
import { historyShortcut } from "./pdfText";
import { observer } from "mobx-react-lite";

import {
  mdiFullscreen,
  mdiFullscreenExit,
  mdiPrinterOutline,
  mdiFilePdfBox,
  mdiFilePlusOutline,
  mdiClose,
  mdiUndo,
  mdiRedo,
} from "@mdi/js";
import { useStore } from "../../../stores/useStore";
import Button from "../../../ui/atoms/buttons/Button";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import Icon from "../../../ui/atoms/Icon";
import { openFiles } from "./pdfOpen";
import usePdfZoom from "./usePdfZoom";
import PdfSurface from "./PdfSurface";
import PdfTools from "./PdfTools";
import PdfSave from "./PdfSave";

function PdfEditor() {
  const { workshop: w, ipc } = useStore();

  const page = w.page;
  const [showPages, setShowPages] = useState(true);

  const { expanded, toggle } = usePdfFullscreen(!!page);
  const viewport = usePdfZoom(w, expanded);
  const print = () =>
    void w.perform(async () => {
      await printPages(w.state.pages);
      return "";
    }, "Не удалось подготовить документ к печати.");
  const open = () =>
    void w.perform(
      () => openFiles(w, ipc),
      "Не удалось открыть PDF. Проверьте доступ к файлу, его целостность и защиту паролем.",
    );
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        w.page &&
        (event.ctrlKey || event.metaKey) &&
        event.code === "KeyP" &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        if (!w.busy && !w.replacement && !document.querySelector('[role="dialog"]')) print();
        return;
      }
      if (
        !w.page ||
        w.busy ||
        w.replacement ||
        document.querySelector('[role="dialog"],dialog[open]')
      )
        return;
      const action = historyShortcut(event);
      if (!action) return;
      event.preventDefault();
      w.history(action === "redo");
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [w]);
  const tooltip = expanded ? "bottom-right" : "top-right";
  const content = (
    <PdfTooltip.Provider value={tooltip}>
      <section
        className={`flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto px-6 py-3 text-[13px] text-main-100 ${expanded ? "fixed inset-0 z-40 bg-main-900" : ""}`}
      >
        {page ? (
          <>
            <header className="flex flex-wrap items-center gap-2">
              <h2
                className="min-w-24 flex-1 truncate text-lg font-semibold"
                title={page.source.name}
              >
                {page.source.name}
              </h2>
              <IconButton
                tooltip={tooltip}
                path={mdiFilePlusOutline}
                label="Добавить PDF"
                onClick={open}
                disabled={w.busy}
              />
              <IconButton
                tooltip={tooltip}
                path={mdiUndo}
                label="Отменить (Ctrl+Z)"
                disabled={!w.past.length || w.busy}
                onClick={() => w.history()}
              />
              <IconButton
                tooltip={tooltip}
                path={mdiRedo}
                label="Повторить (Ctrl+Y)"
                disabled={!w.future.length || w.busy}
                onClick={() => w.history(true)}
              />
              <span className="mx-1 h-5 border-l border-line" />
              <IconButton
                tooltip={tooltip}
                path={expanded ? mdiFullscreenExit : mdiFullscreen}
                label={expanded ? "Выйти из полноэкранного режима (Esc)" : "Во весь экран"}
                aria-pressed={expanded}
                onClick={toggle}
              />
              <IconButton
                tooltip={tooltip}
                path={mdiPrinterOutline}
                label="Печать (Ctrl+P)"
                disabled={w.busy || !!w.replacement}
                onClick={print}
              />
              <PdfSave />
              <IconButton
                tooltip={tooltip}
                path={mdiClose}
                label="Закрыть документ"
                disabled={w.busy}
                needConfirm
                modalSetup={{
                  title: "Закрыть документ?",
                  content: "Несохранённые изменения будут потеряны.",
                  confirmLabel: "Закрыть",
                }}
                onClick={w.close}
              />
            </header>
            <PdfTools showPages={showPages} togglePages={() => setShowPages((v) => !v)} />
            <div className="flex min-h-56 min-w-0 flex-1">
              <AnimatePresence initial={false}>
                {showPages && <PdfPages key="contents" onClose={() => setShowPages(false)} />}
              </AnimatePresence>
              <ScrollArea
                orientation="both"
                ref={viewport}
                data-pdf-scroll
                className="flex min-h-56 min-w-0 flex-1 overflow-auto overscroll-contain rounded-card border border-line bg-main-900 p-4"
              >
                <PdfSurface key={w.state.index} sheet={page} />
              </ScrollArea>
            </div>
          </>
        ) : (
          <div className="mx-auto flex w-full max-w-240 flex-1 flex-col gap-4">
            <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
              Редактор PDF
            </h2>
            <div className="flex min-h-72 flex-1 flex-col items-center justify-center gap-4 rounded-card border border-line bg-tile p-6 text-center">
              <Icon path={mdiFilePdfBox} size={52} className="text-main-400" />
              <div className="max-w-96">
                <h3 className="mb-2 text-lg font-medium">Откройте один или несколько файлов</h3>
                <p className="leading-relaxed text-main-400">
                  Добавьте текст и подпись, измените порядок страниц или объедините документы.
                  Выбранные страницы можно сохранить отдельно, сжать или преобразовать в изображения
                  и текст.
                </p>
              </div>
              <Button tone="primary" onClick={open} disabled={w.busy}>
                <Icon path={mdiFilePlusOutline} size={16} />
                Открыть PDF
              </Button>
              <span className="text-xs text-main-500">До 48 МБ в сумме</span>
            </div>
          </div>
        )}
        {w.busy || w.message ? (
          <p role="status" className="break-words text-main-300">
            {w.busy ? "Обработка…" : w.message}
          </p>
        ) : null}
      </section>
    </PdfTooltip.Provider>
  );
  return expanded ? createPortal(content, document.body) : content;
}
export default observer(PdfEditor);
