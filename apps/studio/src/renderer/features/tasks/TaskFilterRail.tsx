import { mdiViewGridOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { RunKind } from "@zvs/shared";
import type { StatusTone } from "../../ui/atoms/statusTone";
import { KIND_FILTER_LABELS, KIND_ICONS, STATUS_ICONS } from "./runPresentation";
import type { TaskStatusFilter } from "./runGroups";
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
    <>
      <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Статус
      </p>
      {STATUS_FILTERS.map(({ key, ...filter }) => (
        <FilterRailButton
          key={key}
          {...filter}
          icon={key === "active" ? mdiViewGridOutline : STATUS_ICONS[key]}
          active={store.status === key}
          count={store.statusCounts[key]}
          onClick={() => store.setStatus(key)}
        />
      ))}
      <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Вид
      </p>
      <FilterRailButton
        active={store.kind === "all"}
        label="Все виды"
        icon={mdiViewGridOutline}
        count={store.visible.length}
        onClick={() => store.setKind("all")}
      />
      {ACTIVE_KINDS.map((kind) => (
        <FilterRailButton
          key={kind}
          active={store.kind === kind}
          label={KIND_FILTER_LABELS[kind]}
          icon={KIND_ICONS[kind]}
          count={store.kindCounts[kind]}
          onClick={() => store.setKind(kind)}
        />
      ))}
    </>
  );
});
