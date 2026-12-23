import {
  mdiBookOpenOutline,
  mdiPowerPlugOutline,
  mdiPuzzleOutline,
  mdiViewGridOutline,
  mdiWeb,
  mdiWrenchOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import type { ToolSource, ToolTier } from "@zvs/shared";
import { TIER_ICONS } from "../connections/connectionPresentation";
import FilterRailButton from "../../ui/molecules/FilterRailButton";
import { ALL_SOURCES } from "./toolFilters";
import type ToolStore from "./ToolStore";
import { groupTone, TIER_FILTER_LABELS, TIER_TONES } from "./toolPresentation";
import { FilterRowsSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const TIERS: readonly ToolTier[] = ["auto", "ask", "off"];
const SOURCE_ICONS: Record<ToolSource, string> = {
  builtin: mdiWrenchOutline,
  mcp: mdiPowerPlugOutline,
  skill: mdiBookOpenOutline,
  integration: mdiPuzzleOutline,
  browser: mdiWeb,
};

function ToolFilterRail({ store }: { readonly store: ToolStore }) {
  const sourceCounts = store.sourceCounts;
  const tierCounts = store.tierCounts;

  return (
    <>
      <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Разрешение
      </p>
      {TIERS.map((tier) => (
        <FilterRailButton
          key={tier}
          active={store.tier === tier}
          label={TIER_FILTER_LABELS[tier]}
          icon={TIER_ICONS[tier]}
          wrapLabel
          count={tierCounts[tier]}
          tone={TIER_TONES[tier]}
          onClick={() => store.setTierFilter(tier)}
        />
      ))}
      <p className="mt-3.5 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Источники
      </p>
      <FilterRailButton
        active={store.source === ALL_SOURCES}
        label="Все инструменты"
        icon={mdiViewGridOutline}
        count={sourceCounts[ALL_SOURCES] ?? 0}
        onClick={() => {
          store.setSource(ALL_SOURCES);
        }}
      />
      {awaitingData(store) ? <FilterRowsSkeleton /> : null}
      {store.groups.map((group) => (
        <FilterRailButton
          key={group.key}
          active={store.source === group.key}
          label={group.label}
          icon={SOURCE_ICONS[group.source]}
          count={sourceCounts[group.key] ?? 0}
          tone={groupTone(group)}
          onClick={() => {
            store.setSource(group.key);
          }}
        />
      ))}
    </>
  );
}

export default observer(ToolFilterRail);
