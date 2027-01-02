import {
  mdiCheckCircleOutline,
  mdiClockOutline,
  mdiProgressDownload,
  mdiUpdate,
  mdiViewGridOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { CatalogueItemState } from "@zvs/shared";
import FilterRailButton from "../../ui/molecules/FilterRailButton";
import DiskBreakdown from "./DiskBreakdown";
import type DownloadStore from "./DownloadStore";
import {
  KIND_FILTER_LABELS,
  KIND_ICONS,
  STATE_FILTER_LABELS,
  STATE_TONES,
} from "./downloadPresentation";

const STATUS_FILTERS = CatalogueItemState.options.filter((state) => state !== "available");
const STATE_ICONS = {
  installed: mdiCheckCircleOutline,
  update: mdiUpdate,
  downloading: mdiProgressDownload,
  queued: mdiClockOutline,
};
const KIND_FILTERS = [
  "model",
  "speech",
  "vision",
  "reranker",
  "embedding",
  "runtime",
  "voice",
] as const;

export default observer(function DownloadFilterRail({ store }: { readonly store: DownloadStore }) {
  return (
    <>
      <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Вид
      </p>
      <FilterRailButton
        active={store.kind === "all"}
        label="Всё"
        icon={mdiViewGridOutline}
        count={store.catalogue.length}
        onClick={() => store.setKind("all")}
      />
      {KIND_FILTERS.map((kind) => (
        <FilterRailButton
          key={kind}
          active={store.kind === kind}
          label={KIND_FILTER_LABELS[kind]}
          icon={KIND_ICONS[kind]}
          wrapLabel
          count={store.kindCounts[kind]}
          onClick={() => store.setKind(kind)}
        />
      ))}
      <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Состояние
      </p>
      {STATUS_FILTERS.map((state) => (
        <FilterRailButton
          key={state}
          active={store.state === state}
          label={STATE_FILTER_LABELS[state]}
          icon={STATE_ICONS[state]}
          count={store.stateCounts[state]}
          tone={STATE_TONES[state]}
          onClick={() => store.setState(state)}
        />
      ))}

      <div className="flex-1" />
      <DiskBreakdown disk={store.disk} />
    </>
  );
});
