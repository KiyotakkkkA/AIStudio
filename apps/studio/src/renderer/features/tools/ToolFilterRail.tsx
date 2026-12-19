import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import type { ToolTier } from "@zvs/shared";
import FilterRailButton from "../../ui/molecules/FilterRailButton";
import { ALL_SOURCES } from "./toolFilters";
import type ToolStore from "./ToolStore";
import { groupTone, TIER_FILTER_LABELS, TIER_TONES } from "./toolPresentation";
import { FilterRowsSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const TIERS: readonly ToolTier[] = ["auto", "ask", "off"];

function ToolFilterRail({ store }: { readonly store: ToolStore }) {
  const sourceCounts = store.sourceCounts;

  return (
    <ScrollArea role="complementary" aria-label="Фильтры инструментов" className="mosaic-facets">
      <ScrollArea className="flex min-h-0 flex-1 flex-col gap-0.5">
        <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
          Источники
        </p>
        <FilterRailButton
          active={store.source === ALL_SOURCES}
          label="Все инструменты"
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
            count={sourceCounts[group.key] ?? 0}
            tone={groupTone(group)}
            onClick={() => {
              store.setSource(group.key);
            }}
          />
        ))}
      </ScrollArea>
    </ScrollArea>
  );
}

export default observer(ToolFilterRail);

export const ToolFilters = observer(function ToolFilters({ store }: { readonly store: ToolStore }) {
  const tierCounts = store.tierCounts;
  return (
    <ScrollArea orientation="horizontal" className="mosaic-filters">
      <p className="mt-4 px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        Разрешение
      </p>
      {TIERS.map((tier) => (
        <FilterRailButton
          key={tier}
          active={store.tier === tier}
          label={TIER_FILTER_LABELS[tier]}
          count={tierCounts[tier]}
          tone={TIER_TONES[tier]}
          onClick={() => {
            store.setTierFilter(tier);
          }}
        />
      ))}
    </ScrollArea>
  );
});
