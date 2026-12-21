import { mdiCancel, mdiCheckCircleOutline, mdiHelpCircleOutline, mdiWrenchOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import type { ToolTier } from "@zvs/shared";
import Chip from "../../ui/atoms/Chip";
import SegmentedControl from "../../ui/atoms/SegmentedControl";
import EmptyState from "../../ui/molecules/EmptyState";
import SchemaView from "./SchemaView";
import type ToolStore from "./ToolStore";
import { sourceLabel } from "./toolPresentation";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";
import { RailSkeleton } from "../../ui/organisms/PageSkeletons";

const TIER_OPTIONS: readonly { value: ToolTier; label: string; icon: string }[] = [
  { value: "auto", icon: mdiCheckCircleOutline, label: "auto" },
  { value: "ask", icon: mdiHelpCircleOutline, label: "ask" },
  { value: "off", icon: mdiCancel, label: "off" },
];

const SECTION = "text-[11px] font-semibold tracking-[0.08em] text-main-400 uppercase";

function ToolDetailRail({ store }: { readonly store: ToolStore }) {
  const tool = store.selected;
  const tier = store.selectedTier;

  return (
    <aside
      aria-label="Инструмент"
      className="flex min-h-0 w-[clamp(16rem,22vw,21rem)] flex-none flex-col mx-3 mb-4 overflow-hidden rounded-card bg-window-sidebar"
    >
      {(tool === null || tier === null) && awaitingData(store) ? (
        <RailSkeleton />
      ) : tool === null || tier === null ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState
            icon={mdiWrenchOutline}
            title="Инструмент не выбран"
            description="Выберите инструмент в таблице, чтобы увидеть его схему и разрешение."
          />
        </div>
      ) : (
        <ScrollArea className="flex min-h-0 flex-1 flex-col gap-3 px-3.5 py-4">
          <div>
            <h2 className="m-0 font-mono text-[13.5px] font-medium break-all text-main-50">
              {tool.key}
            </h2>
            {tool.displayName !== tool.key ? (
              <p className="m-0 mt-0.5 text-[12px] text-main-300">{tool.displayName}</p>
            ) : null}
            <p className="m-0 mt-1 text-[11.5px] leading-normal text-main-400">
              {tool.description.length > 0 ? tool.description : "Описание не задано источником."}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.25">
            <Chip tone={tool.source === "builtin" ? "accent" : "neutral"}>
              {sourceLabel(tool, store.groups)}
            </Chip>
            {tool.source === "builtin" ? null : <Chip>{tool.source}</Chip>}
            {tool.readOnly ? <Chip>read-only</Chip> : null}
            {tool.destructive ? <Chip>destructive</Chip> : null}
            {tool.enabled ? null : <Chip>выключен</Chip>}
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-main-400">Разрешение</span>
            <div className={store.isBusy(tool.id) ? "pointer-events-none opacity-60" : undefined}>
              <SegmentedControl
                label="Разрешение инструмента"
                value={tier}
                options={TIER_OPTIONS}
                onChange={(next) => {
                  void store.setTier(tool.id, next);
                }}
              />
            </div>
          </div>

          <h3 className={`m-0 mt-0.5 ${SECTION}`}>Входная схема</h3>
          <SchemaView schema={tool.inputSchema} />
        </ScrollArea>
      )}
    </aside>
  );
}

export default observer(ToolDetailRail);
