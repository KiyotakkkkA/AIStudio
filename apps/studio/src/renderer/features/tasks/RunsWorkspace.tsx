import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { mdiCalendarMonthOutline, mdiCalendarToday, mdiCalendarWeek, mdiHistory } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useSearchParams } from "react-router-dom";
import { RunId, RunKind, RunStatus } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import Button from "../../ui/atoms/buttons/Button";
import SidePanel from "../../ui/molecules/SidePanel";
import { DETAIL_PANEL, FILTER_PANEL } from "./taskPanels";
import PageHeader from "../../ui/organisms/PageHeader";
import TextInput from "../../ui/atoms/TextInput";
import EmptyState from "../../ui/molecules/EmptyState";
import RunDetailPanel from "./RunDetailPanel";
import RunHistoryRow from "./RunHistoryRow";
import PageTabs from "../../ui/molecules/PageTabs";

import FilterRailButton from "../../ui/molecules/FilterRailButton";
import { KIND_FILTER_LABELS, STATUS_LABELS, STATUS_TONES } from "./runPresentation";
import type { RunRangeKey } from "./RunHistoryStore";
import Alert from "../../ui/molecules/Alert";
import { TableSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const RANGES: readonly { key: RunRangeKey; label: string; icon: string }[] = [
  { key: "all", icon: mdiHistory, label: "За всё время" },
  { key: "today", icon: mdiCalendarToday, label: "За сутки" },
  { key: "week", icon: mdiCalendarWeek, label: "За 7 дней" },
  { key: "month", icon: mdiCalendarMonthOutline, label: "За 30 дней" },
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
          <>
            <div className="w-64">
              <TextInput
                preset="search"
                aria-label="Поиск по запускам и шагам"
                placeholder="Поиск по названию, id и шагам…"
                value={store.query}
                onChange={(event) => store.setQuery(event.target.value)}
              />
            </div>
            <Button tone="ghost" disabled={!store.filtered} onClick={store.reset}>
              Сбросить
            </Button>
          </>
        }
      />

      <div className="mosaic-filters">
        <PageTabs
          label="Период"
          value={store.range}
          tabs={RANGES.map(({ key, label, icon }) => ({
            value: key,
            label,
            icon,
            count: key === "all" ? store.counts.total : store.runs.length,
          }))}
          onChange={(range) => store.setRange(range)}
        />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1">
        <SidePanel {...FILTER_PANEL} open={store.filtersOpen} toggle={store.toggleFilters}>
          <ScrollArea className="mosaic-facets task-filters">
            <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
              Статус
            </p>
            {RunStatus.options.map((status) => (
              <FilterRailButton
                key={status}
                active={store.statuses.includes(status)}
                label={STATUS_LABELS[status]}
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
                  count={store.counts.byKind[kind]}
                  onClick={() => store.toggleKind(kind)}
                />
              ))}
          </ScrollArea>
        </SidePanel>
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
        <SidePanel
          {...DETAIL_PANEL}
          width="clamp(19rem, 29vw, 26.25rem)"
          open={store.detailsOpen}
          toggle={store.toggleDetails}
        >
          <RunDetailPanel store={store} />
        </SidePanel>
      </div>
    </div>
  );
});
