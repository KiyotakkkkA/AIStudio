import { Tooltip } from "@kiyotakkkka/zvs-uikit-lib";
import { observer } from "mobx-react-lite";
import {
  mdiDockLeft,
  mdiChevronLeft,
  mdiChevronRight,
  mdiMinus,
  mdiPlus,
  mdiTextBoxEditOutline,
  mdiFormatText,
  mdiSignatureFreehand,
  mdiMarker,
  mdiPencilOutline,
  mdiEraser,
} from "@mdi/js";
import { useStore } from "../../../stores/useStore";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import Button from "../../../ui/atoms/buttons/Button";
import { MIN_ZOOM, MAX_ZOOM, stepZoom } from "./pdfZoom";
import PdfPageMenu from "./PdfPageMenu";

const tools = [
  ["replace", "Выделите текст и нажмите правую кнопку мыши", mdiTextBoxEditOutline],
  ["text", "Добавить текст", mdiFormatText],
  ["highlight", "Выделить маркером", mdiMarker],
  ["pen", "Перо", mdiPencilOutline],
  ["signature", "Нарисовать подпись без цифрового сертификата", mdiSignatureFreehand],
  ["cover", "Белая заливка сохраняет исходный текст в файле", mdiEraser],
] as const;

function PdfTools({ showPages, togglePages }: { showPages: boolean; togglePages: () => void }) {
  const { workshop: w } = useStore();
  const { index, pages } = w.state;
  const first = index === 0,
    last = index === pages.length - 1;
  return (
    <fieldset disabled={w.busy} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1 rounded-control border border-line bg-tile p-1">
        <IconButton
          path={mdiDockLeft}
          size="md"
          iconSize={18}
          tooltip="top-left"
          label={showPages ? "Скрыть оглавление" : "Показать оглавление"}
          aria-expanded={showPages}
          aria-controls={showPages ? "pdf-contents" : undefined}
          onClick={togglePages}
          className={showPages ? "bg-accent-soft text-main-50" : ""}
        />
        <div className="mx-1 h-5 border-l border-line" />
        <IconButton
          tooltip="top-left"
          path={mdiChevronLeft}
          label="Предыдущая страница"
          disabled={first}
          onClick={() => w.go(index - 1)}
        />
        <span className="tabular-nums">
          {(index + 1).toLocaleString("ru-RU")} / {pages.length.toLocaleString("ru-RU")}
        </span>
        <IconButton
          tooltip="top-left"
          path={mdiChevronRight}
          label="Следующая страница"
          disabled={last}
          onClick={() => w.go(index + 1)}
        />
        <div className="mx-1 h-5 border-l border-line" />
        <PdfPageMenu />
        <div className="mx-1 h-5 border-l border-line" />
        {tools.map(([tool, label, path]) => (
          <IconButton
            tooltip="top-left"
            key={tool}
            path={path}
            label={label}
            size="md"
            iconSize={18}
            aria-pressed={w.tool === tool}
            tone={w.tool === tool ? "primary" : "ghost"}
            onClick={() => w.configure({ tool })}
          />
        ))}
        {w.tool === "text" || w.tool === "pen" || w.tool === "signature" ? (
          <div className="ml-1 flex items-center gap-2 border-l border-line pl-3">
            <input
              type="color"
              aria-label="Цвет"
              className="size-6 cursor-pointer rounded-control"
              value={w.color}
              onChange={(event) => w.configure({ color: event.target.value })}
            />
            {w.tool !== "signature" ? (
              <>
                <input
                  type="range"
                  aria-label="Размер"
                  className="w-20"
                  min={6}
                  max={72}
                  value={w.size}
                  onChange={(event) => w.configure({ size: Number(event.target.value) })}
                />
                <span className="tabular-nums text-main-400">{w.size.toLocaleString("ru-RU")}</span>
              </>
            ) : null}
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            tooltip="top-right"
            path={mdiMinus}
            label="Уменьшить (Ctrl + колесо вниз)"
            disabled={w.zoom <= MIN_ZOOM}
            onClick={() => w.configure({ zoom: stepZoom(w.zoom, -1) })}
          />
          <Tooltip placement="top-left" label="Сбросить масштаб">
            <Button size="sm" tone="ghost" onClick={() => w.configure({ zoom: 1 })}>
              {(w.zoom * 100).toLocaleString("ru-RU")} %
            </Button>
          </Tooltip>
          <IconButton
            tooltip="top-right"
            path={mdiPlus}
            label="Увеличить (Ctrl + колесо вверх)"
            disabled={w.zoom >= MAX_ZOOM}
            onClick={() => w.configure({ zoom: stepZoom(w.zoom, 1) })}
          />
        </div>
      </div>
    </fieldset>
  );
}
export default observer(PdfTools);
