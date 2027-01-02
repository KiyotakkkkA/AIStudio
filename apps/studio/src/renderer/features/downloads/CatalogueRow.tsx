import { mdiDeleteOutline } from "@mdi/js";
import type { CatalogueItemDto } from "@zvs/shared";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import StatusDot from "../../ui/atoms/StatusDot";
import { STATUS_TONE_TEXT } from "../../ui/atoms/statusTone";
import {
  formatBytes,
  KIND_ICONS,
  removalPrompt,
  STATE_LABELS,
  STATE_TONES,
} from "./downloadPresentation";

export interface CatalogueRowProps {
  readonly item: CatalogueItemDto;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly removable: boolean;
  readonly onSelect: () => void;
  readonly onDownload: () => void;
  readonly onRemove: () => void;
}

export default function CatalogueRow({
  item,
  selected,
  busy,
  removable,
  onSelect,
  onDownload,
  onRemove,
}: CatalogueRowProps) {
  const tone = STATE_TONES[item.state];
  const blocked = item.blockedReason;
  const installed = item.state === "installed";
  const updatable = item.state === "update";
  const inFlight = item.state === "downloading" || item.state === "queued";
  const subline = [
    item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : undefined,
    item.dimension === undefined ? undefined : `${String(item.dimension)} dim`,
    updatable && item.installedVersion !== undefined
      ? `установлено ${item.installedVersion} · доступно ${item.version ?? "новее"}`
      : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

  return (
    <div
      onClick={onSelect}
      className={`flex min-w-0 items-center gap-3 rounded-card border border-line px-3.5 py-3 ${
        selected ? "bg-accent-soft" : "bg-window-section hover:bg-tile"
      }`}
    >
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="flex size-8 flex-none items-center justify-center rounded-control bg-main-700 text-main-300">
          <Icon path={KIND_ICONS[item.kind]} size={16} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.75">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold [overflow-wrap:anywhere] text-main-100">
              {item.displayName}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-main-400">
            <span className={updatable ? "text-warn" : ""}>{subline}</span>
            {item.version === undefined ? null : <Chip>{item.version}</Chip>}
            <span className={`inline-flex items-center gap-1.5 ${STATUS_TONE_TEXT[tone]}`}>
              <StatusDot tone={tone} />
              {STATE_LABELS[item.state]}
            </span>
          </span>
          {blocked === undefined ? null : (
            <span className="truncate text-[11px] text-err" title={blocked}>
              {blocked}
            </span>
          )}
        </span>
      </button>

      {inFlight ? null : installed ? (
        <IconButton
          tone="danger"
          size="md"
          path={mdiDeleteOutline}
          label={removable ? "Удалить" : "Файл установлен не через этот каталог"}
          disabled={busy || !removable}
          needConfirm
          modalSetup={{
            title: `Удалить «${item.displayName}»?`,
            content: removalPrompt(item),
            confirmLabel: "Удалить",
          }}
          onClick={onRemove}
        />
      ) : (
        <Button
          tone="secondary"
          disabled={busy || !item.downloadable}
          title={blocked}
          onClick={onDownload}
        >
          {updatable ? "Обновить" : "Скачать"}
        </Button>
      )}
    </div>
  );
}
