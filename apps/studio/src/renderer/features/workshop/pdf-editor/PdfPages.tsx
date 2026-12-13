import { motion, useIsPresent } from "motion/react";
import { useTransition } from "../../../ui/motion/fx";
import { mdiClose } from "@mdi/js";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import { PdfTooltip } from "./PdfTooltip";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useContext, useEffect, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { useStore } from "../../../stores/useStore";
import PdfPreview from "./PdfPreview";

const row = 264;
function PdfPages({ onClose }: { onClose: () => void }) {
  const layout = useTransition("layout");
  const isPresent = useIsPresent();
  const tooltip = useContext(PdfTooltip);
  const { workshop: w } = useStore();
  const { index, pages } = w.state;
  const rail = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState(0);
  const [visible, setVisible] = useState(6);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setVisible(Math.ceil(el.clientHeight / row) + 2));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    if (index * row < el.scrollTop) el.scrollTop = index * row;
    else if ((index + 1) * row > el.scrollTop + el.clientHeight)
      el.scrollTop = (index + 1) * row - el.clientHeight;
  }, [index, pages.length]);
  return (
    <motion.div
      inert={!isPresent}
      initial={{ width: 0 }}
      animate={{ width: "auto" }}
      exit={{ width: 0 }}
      transition={layout}
      className="flex min-w-0 flex-none overflow-hidden"
    >
      <aside
        id="pdf-contents"
        aria-label="Оглавление"
        className="mr-3 flex min-h-0 w-48 flex-none flex-col overflow-hidden rounded-card border border-line bg-tile xl:w-64"
      >
        <header className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
          <h3 className="font-semibold">Оглавление</h3>
          <IconButton
            path={mdiClose}
            label="Скрыть оглавление"
            tooltip={tooltip}
            onClick={onClose}
          />
        </header>
        <ScrollArea
          ref={rail}
          className="min-h-0 flex-1"
          onScroll={(event) =>
            setStart(Math.max(0, Math.floor(event.currentTarget.scrollTop / row) - 1))
          }
        >
          <div style={{ height: pages.length * row, paddingTop: start * row }}>
            {pages.slice(start, start + visible).map((sheet, i) => {
              const position = start + i;
              return (
                <button
                  key={position}
                  type="button"
                  className="group flex w-full flex-col items-center justify-center gap-2 text-xs text-main-400 tabular-nums aria-[current=page]:font-semibold aria-[current=page]:text-main-50"
                  style={{ height: row }}
                  disabled={w.busy}
                  aria-current={position === index ? "page" : undefined}
                  onClick={() => w.go(position)}
                >
                  <PdfPreview sheet={sheet} selected={position === index} />
                  {(position + 1).toLocaleString("ru-RU")}
                </button>
              );
            })}
          </div>
        </ScrollArea>
      </aside>
    </motion.div>
  );
}
export default observer(PdfPages);
