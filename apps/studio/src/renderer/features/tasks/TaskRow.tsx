import { mdiRefresh, mdiStopCircleOutline } from "@mdi/js";
import type { RunSummaryDto } from "@zvs/shared";
import Button from "../../ui/atoms/buttons/Button";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import StatusDot from "../../ui/atoms/StatusDot";
import { STATUS_TONE_TEXT } from "../../ui/atoms/statusTone";
import {
  formatElapsed,
  KIND_ICONS,
  KIND_LABELS,
  progressPercent,
  runElapsed,
  runNote,
  runSubline,
  shortRunId,
  STATUS_LABELS,
  STATUS_TONES,
} from "./runPresentation";

export interface TaskRowProps {
  readonly run: RunSummaryDto;
  readonly now: number;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly nested?: boolean;
  readonly onSelect: () => void;
  readonly onStop: () => void;
  readonly onRetry: () => void;
  readonly onReview: () => void;
}

const BAR_TONE: Record<string, string> = {
  warn: "bg-warn",
  err: "bg-err",
  ok: "bg-ok",
  accent: "bg-accent-dark",
  idle: "bg-main-600",
};

export default function TaskRow({
  run,
  now,
  selected,
  busy,
  nested = false,
  onSelect,
  onStop,
  onRetry,
  onReview,
}: TaskRowProps) {
  const tone = STATUS_TONES[run.status];
  const note = runNote(run);
  const percent = progressPercent(run.progress);
  const live = run.status === "running" || run.status === "blocked";
  const stoppable = live || run.status === "queued";
  return (
    <div
      onClick={onSelect}
      className={`flex items-center gap-3 border-b border-line py-3 pr-5 ${nested ? "pl-14" : "pl-5"} ${
        selected ? "bg-main-750 shadow-[inset_2px_0_0_var(--color-accent-dark)]" : "hover:bg-main-800"
      }`}
    >
      <button
        aria-current={selected ? "true" : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span
          className={`flex size-9 flex-none items-center justify-center rounded-control bg-main-700 ${STATUS_TONE_TEXT[tone]}`}
        >
          <Icon path={KIND_ICONS[run.kind]} size={16} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.75">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-semibold text-main-100">{run.title}</span>
            <Chip>{KIND_LABELS[run.kind]}</Chip>
            <Chip title={run.id}>
              <span className="font-mono">{shortRunId(run.id)}</span>
            </Chip>
            {run.retryOfId === undefined ? null : <Chip title={run.retryOfId}>повтор</Chip>}
          </span>
          <span className="flex min-w-0 items-center gap-2.25">
            <span className="flex-none font-mono text-[11px] text-main-400">
              {runSubline(run)}
            </span>
            {note ? (
              <span className={`truncate text-[11px] ${STATUS_TONE_TEXT[tone]}`} title={note}>
                {note}
              </span>
            ) : (
              <span className="flex-none font-mono text-[11px] text-main-500">
                {run.startedAt === undefined
                  ? "ожидает запуска"
                  : `начат в ${new Date(run.startedAt).toLocaleTimeString("ru-RU", { hour12: false })}`}
              </span>
            )}
          </span>
          {live ? (
            <span className="mt-0.75 block h-1 w-full rounded-full bg-main-700">
              <span
                className={`block h-1 rounded-sm ${BAR_TONE[tone] ?? "bg-accent-dark"}`}
                style={{ width: `${String(percent)}%` }}
              />
            </span>
          ) : null}
        </span>
      </button>
      <span className="w-14 flex-none text-right font-mono text-[11px] text-main-300">
        {run.status === "queued" ? "" : formatElapsed(runElapsed(run, now))}
      </span>
      <Chip tone="neutral" title={STATUS_LABELS[run.status]}>
        <StatusDot tone={tone} />
        <span className={STATUS_TONE_TEXT[tone]}>{STATUS_LABELS[run.status]}</span>
      </Chip>
      {run.status === "blocked" && run.approval !== undefined ? (
        <Button size="sm" tone="primary" disabled={busy} onClick={onReview}>
          Решить
        </Button>
      ) : null}
      {(run.status === "failed" || run.status === "interrupted") &&
      run.kind !== "subagent" &&
      run.kind !== "scenario" &&
      run.kind !== "agentic" ? (
        <Button size="sm" tone="secondary" disabled={busy} onClick={onRetry}>
          <Icon path={mdiRefresh} size={14} />
          Повторить
        </Button>
      ) : null}
      {stoppable ? (
        <IconButton
          path={mdiStopCircleOutline}
          aria-label={`Остановить ${run.title}`}
          label="Остановить"
          tooltip="left-center"
          disabled={busy}
          onClick={onStop}
        />
      ) : null}
    </div>
  );
}
