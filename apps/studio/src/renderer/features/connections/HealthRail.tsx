import IconButton from "../../ui/atoms/buttons/IconButton";
import { mdiDockRight, mdiHeartPulse } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import EmptyState from "../../ui/molecules/EmptyState";
import type ConnectionStore from "./ConnectionStore";
import {
  formatLatency,
  formatLogTime,
  formatUptime,
  LOG_LEVEL_TEXT,
} from "./connectionPresentation";

const HEADING = "text-ui font-semibold text-main-200";

function HealthRail({ store }: { readonly store: ConnectionStore }) {
  const health = store.selectedHealth;
  const server = store.selectedServer;

  const open = store.healthOpen;
  const metrics: readonly { label: string; value: string; warn?: boolean }[] = [
    { label: "Время работы", value: formatUptime(health?.uptimeMs ?? null) },
    { label: "Перезапуски за сессию", value: String(health?.restarts ?? 0) },
    { label: "Вызовы · 24 ч", value: String(health?.calls ?? 0) },
    { label: "Медианная задержка", value: formatLatency(health?.medianLatencyMs ?? null) },
    {
      label: "Ошибки · 24 ч",
      value: String(health?.errors ?? 0),
      warn: (health?.errors ?? 0) > 0,
    },
  ];
  const log = health?.recentLog ?? [];

  return (
    <div
      id="server-health"
      inert={!open}
      aria-hidden={!open}
      className={`relative my-4 min-h-0 shrink-0 overflow-hidden rounded-card anim-on:transition-[width,opacity] anim-on:duration-150 anim-full:duration-[220ms] ease-out @max-[900px]/connections:absolute @max-[900px]/connections:inset-y-0 @max-[900px]/connections:right-5 @max-[900px]/connections:z-10 ${open ? "w-71.5 opacity-100 @max-[900px]/connections:shadow-pop" : "w-0 opacity-0"}`}
    >
      <aside
        aria-label="Состояние сервера"
        className="absolute inset-y-0 left-0 flex w-71.5 flex-col gap-3 bg-window-workspace px-3.5 pt-3 pb-4 @max-[900px]/connections:bg-main-900"
      >
        <div className="flex shrink-0 items-center gap-2">
          <IconButton
            label="Скрыть состояние и журнал сервера"
            tooltip="bottom-right"
            path={mdiDockRight}
            iconSize={17}
            className="-ml-1.5"
            aria-expanded={open}
            aria-controls="server-health"
            onClick={store.toggleHealth}
          />
          <h2 className={HEADING}>Состояние</h2>
        </div>
        {server === null || store.form?.isNew === true ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={mdiHeartPulse}
              title="Нет данных"
              description="Данные появятся после первого подключения."
            />
          </div>
        ) : (
          <>
            <div className="flex flex-none flex-col gap-2.25 rounded-xl bg-window-section p-3">
              {metrics.map((metric) => (
                <div key={metric.label} className="flex justify-between gap-2 text-caption">
                  <span className="text-main-400">{metric.label}</span>
                  <span
                    className={`font-mono ${metric.warn === true ? "text-warn" : "text-main-100"}`}
                  >
                    {metric.value}
                  </span>
                </div>
              ))}
            </div>

            <div className={`mt-0.5 ${HEADING}`}>Журнал</div>
            <ScrollArea className="flex min-h-0 flex-1 flex-col rounded-xl bg-window-section px-2.75 py-2.5 font-mono text-meta/[1.8]">
              {log.length === 0 ? (
                <span className="text-main-500">Сервер пока ничего не писал в этой сессии.</span>
              ) : (
                log.map((line, index) => (
                  <div
                    key={`${String(line.at)}-${String(index)}`}
                    className={LOG_LEVEL_TEXT[line.level]}
                  >
                    <span className="text-main-500">{formatLogTime(line.at)}</span>{" "}
                    <span className="wrap-break-word">{line.line}</span>
                  </div>
                ))
              )}
            </ScrollArea>
          </>
        )}
      </aside>
    </div>
  );
}

export default observer(HealthRail);
