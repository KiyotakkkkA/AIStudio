import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { mdiCalendarMonthOutline, mdiCalendarToday, mdiCalendarWeek, mdiHistory } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useSearchParams } from "react-router-dom";
import { RunId, RunKind, RunStatus } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import Button from "../../ui/atoms/buttons/Button";
import SidePanel from "../../ui/molecules/SidePanel";
import FilterPanel from "../../ui/molecules/FilterPanel";
import { DETAIL_PANEL } from "./taskPanels";
import PageHeader from "../../ui/organisms/PageHeader";
import RunSearch from "./RunSearch";
import EmptyState from "../../ui/molecules/EmptyState";
import RunDetailPanel from "./RunDetailPanel";
import RunHistoryRow from "./RunHistoryRow";
import FilterRailButton from "../../ui/molecules/FilterRailButton";
import {
  KIND_FILTER_LABELS,
  KIND_ICONS,
  STATUS_ICONS,
  STATUS_LABELS,
  STATUS_TONES,
} from "./runPresentation";
import type { RunRangeKey } from "./RunHistoryStore";
import Alert from "../../ui/molecules/Alert";
import { TableSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const RANGES: readonly { key: RunRangeKey; label: string; icon: string }[] = [
  { key: "all", label: "За всё время", icon: mdiHistory },
  { key: "today", label: "За сутки", icon: mdiCalendarToday },
  { key: "week", label: "За 7 дней", icon: mdiCalendarWeek },
  { key: "month", label: "За 30 дней", icon: mdiCalendarMonthOutline },
];

export default observer(function RunsWorkspace() {
  const { runs: store } = useStore();
  const [params] = useSearchParams();
  const requested = params.get("run");

  useEffect(() => {
    void store.mount();
    return store.dispose;
  }, [store]);

  useEffect(() => {
    const parsed = RunId.safeParse(requested);
    if (parsed.success) void store.select(parsed.data);
  }, [store, requested]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        icon={mdiHistory}
        title="Запуски и логи"
        subtitle="История выполнения, результаты и журналы запусков"
        actions={
          <Button tone="ghost" disabled={!store.filtered} onClick={store.reset}>
            Сбросить
          </Button>
        }
      />

      <div className="mosaic-filters">
        <RunSearch value={store.query} onChange={store.setQuery} />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1">
        <FilterPanel open={store.filtersOpen} toggle={store.toggleFilters}>
          <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
            Период
          </p>
          {RANGES.map(({ key, label, icon }) => (
            <FilterRailButton
              key={key}
              active={store.range === key}
              label={label}
              icon={icon}
              count={key === "all" ? store.counts.total : store.runs.length}
              onClick={() => store.setRange(key)}
            />
          ))}
          <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
            Статус
          </p>
          {RunStatus.options.map((status) => (
            <FilterRailButton
              key={status}
              active={store.statuses.includes(status)}
              label={STATUS_LABELS[status]}
              icon={STATUS_ICONS[status]}
              tone={STATUS_TONES[status]}
              count={store.counts.byStatus[status]}
              onClick={() => store.toggleStatus(status)}
            />
          ))}
          <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
            Вид
          </p>
          {RunKind.options
            .filter(
              (kind) =>
                (kind !== "scenario" && kind !== "agentic") ||
                store.counts.byKind[kind] > 0 ||
                store.kinds.includes(kind),
            )
            .map((kind) => (
              <FilterRailButton
                key={kind}
                active={store.kinds.includes(kind)}
                label={KIND_FILTER_LABELS[kind]}
                icon={KIND_ICONS[kind]}
                count={store.counts.byKind[kind]}
                onClick={() => store.toggleKind(kind)}
              />
            ))}
        </FilterPanel>
        <ScrollArea orientation="horizontal" className="min-h-0 min-w-0 flex-1">
          <div className="flex h-full min-w-80 flex-col">
            {store.error === null ? null : (
              <Alert
                bar
                action={
                  <Button
                    size="sm"
                    tone="ghost"
                    onClick={() => {
                      void store.load();
                    }}
                  >
                    Повторить
                  </Button>
                }
              >
                {store.error}
              </Alert>
            )}
            <ScrollArea className="flex min-h-0 flex-1 flex-col">
              {awaitingData(store) ? <TableSkeleton rows={10} /> : null}
              {store.rows.map(({ run, nested }) => (
                <RunHistoryRow
                  key={run.id}
                  run={run}
                  nested={nested}
                  selected={store.selectedId === run.id}
                  onSelect={() => void store.select(run.id)}
                />
              ))}
              {store.hasMore ? (
                <div className="flex justify-center p-3">
                  <Button
                    tone="secondary"
                    disabled={store.loadingMore}
                    onClick={() => {
                      void store.loadMore();
                    }}
                  >
                    Показать ещё
                  </Button>
                </div>
              ) : null}
              {store.loaded && store.runs.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <EmptyState
                    icon={mdiHistory}
                    title={store.filtered ? "Ничего не найдено" : "Запусков пока нет"}
                    description={
                      store.filtered
                        ? "Измените фильтры или поисковый запрос."
                        : "История завершённых запусков со шагами и журналами отображается здесь."
                    }
                  />
                </div>
              ) : null}
            </ScrollArea>
          </div>
        </ScrollArea>
        <SidePanel {...DETAIL_PANEL} open={store.detailsOpen} toggle={store.toggleDetails}>
          <RunDetailPanel store={store} />
        </SidePanel>
      </div>
    </div>
  );
});
