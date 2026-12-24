import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiFilterOutline } from "@mdi/js";
import type { ReactNode } from "react";
import SidePanel from "./SidePanel";

interface FilterPanelProps {
  readonly open: boolean;
  readonly toggle: () => void;
  readonly children: ReactNode;
}

export default function FilterPanel({ open, toggle, children }: FilterPanelProps) {
  return (
    <SidePanel
      side="left"
      title="Фильтры"
      hideLabel="Скрыть фильтры"
      showLabel="Показать фильтры"
      icon={mdiFilterOutline}
      width="var(--zvs-filter-panel-width)"
      open={open}
      toggle={toggle}
    >
      <ScrollArea className="mosaic-facets">{children}</ScrollArea>
    </SidePanel>
  );
}
