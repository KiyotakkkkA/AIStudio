import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { observer } from "mobx-react-lite";
import { RunKind } from "@zvs/shared";
import type { StatusTone } from "../../ui/atoms/statusTone";
import { KIND_FILTER_LABELS } from "./runPresentation";
import type { TaskStatusFilter } from "./runGroups";
import PageTabs from "../../ui/molecules/PageTabs";
import StatusDot from "../../ui/atoms/StatusDot";
import { mdiViewGridOutline } from "@mdi/js";
import FilterRailButton from "../../ui/molecules/FilterRailButton";
import type TaskStore from "./TaskStore";

const STATUS_FILTERS: readonly { key: TaskStatusFilter; label: string; tone?: StatusTone }[] = [
  { key: "active", label: "Всё активное" },
  { key: "running", label: "Выполняется", tone: "accent" },
  { key: "queued", label: "В очереди", tone: "idle" },
  { key: "blocked", label: "Ждут решения", tone: "warn" },
  { key: "failed", label: "С ошибкой", tone: "err" },
];

const ACTIVE_KINDS = RunKind.options.filter((kind) => kind !== "scenario" && kind !== "agentic");

export default observer(function TaskFilterRail({ store }: { readonly store: TaskStore }) {
  return (
    <ScrollArea role="complementary" aria-label="Фильтры задач" className="mosaic-facets">
      <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Вид
      </p>
      <FilterRailButton
        active={store.kind === "all"}
        label="Все виды"
        count={store.visible.length}
        onClick={() => store.setKind("all")}
      />
      {ACTIVE_KINDS.map((kind) => (
        <FilterRailButton
          key={kind}
          active={store.kind === kind}
          label={KIND_FILTER_LABELS[kind]}
          count={store.kindCounts[kind]}
          onClick={() => store.setKind(kind)}
        />
      ))}
      <div className="flex-1" />
      <p className="rounded-card border border-line bg-main-900 p-2.75 text-[12px] leading-[1.55] text-main-400">
        Задачи — это то, что происходит сейчас. Завершённая работа и её журналы живут в разделе
        «Запуски и логи».
      </p>
    </ScrollArea>
  );
});

export const TaskFilters = observer(function TaskFilters({ store }: { readonly store: TaskStore }) {
  return (
    <div className="mosaic-filters">
      <PageTabs
        label="Статус"
        value={store.status}
        tabs={STATUS_FILTERS.map(({ key, label, tone }) => ({
          value: key,
          label,
          count: store.statusCounts[key],
          icon: tone ? <StatusDot tone={tone} /> : mdiViewGridOutline,
        }))}
        onChange={(status) => store.setStatus(status)}
      />
    </div>
  );
});
