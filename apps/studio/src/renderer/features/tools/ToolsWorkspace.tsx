import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiWrenchOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import FilterPanel from "../../ui/molecules/FilterPanel";
import PageHeader from "../../ui/organisms/PageHeader";
import { useStore } from "../../stores/useStore";
import TextInput from "../../ui/atoms/TextInput";
import ToolFilterRail from "./ToolFilterRail";
import ToolTable from "./ToolTable";
import Alert from "../../ui/molecules/Alert";

function ToolsWorkspace() {
  const { tools: store } = useStore();
  const [filtersOpen, setFiltersOpen] = useState(true);

  useEffect(() => {
    store.mount();
    return store.dispose;
  }, [store]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        icon={mdiWrenchOutline}
        title="Инструменты"
        subtitle="Доступные действия и правила использования инструментов"
      />

      {store.error === null ? null : (
        <Alert className="mx-6 mt-3" onDismiss={store.dismissError}>
          {store.error}
        </Alert>
      )}

      <div className="mosaic-filters">
        <div className="w-64 max-w-full">
          <TextInput
            preset="search"
            aria-label="Поиск инструментов"
            placeholder="Поиск инструментов…"
            value={store.query}
            onChange={(event) => store.setQuery(event.currentTarget.value)}
          />
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1">
        <FilterPanel open={filtersOpen} toggle={() => setFiltersOpen((open) => !open)}>
          <ToolFilterRail store={store} />
        </FilterPanel>
        <ScrollArea orientation="horizontal" className="flex min-h-0 min-w-0 flex-1">
          <ToolTable store={store} />
        </ScrollArea>
      </div>
    </div>
  );
}

export default observer(ToolsWorkspace);
