import { mdiMagnify, mdiWrenchOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { Floating, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import ToolTierButton from "../permissions/ToolTierButton";
import Chip from "../../ui/atoms/Chip";
import EmptyState from "../../ui/molecules/EmptyState";
import { effectiveTier } from "./toolFilters";
import type ToolStore from "./ToolStore";
import { formatLastUsed, sourceLabel } from "./toolPresentation";
import { TableSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";
import ToolRowDetails from "./ToolRowDetails";
import ToolStatusIndicator from "./ToolStatusIndicator";

const HEAD = "text-[10px] font-semibold tracking-[0.07em] text-main-500 uppercase";

function ToolTable({ store }: { readonly store: ToolStore }) {
  const rows = store.visible;
  const groups = store.groups;

  return (
    <section aria-label="Реестр инструментов" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-3 border-b border-line px-3.75 py-2.75">
        <span className={`flex-1 ${HEAD}`}>Инструмент</span>
        <span className={`w-26 flex-none ${HEAD}`}>Источник</span>
        <span className={`w-18.5 flex-none ${HEAD}`}>Разрешение</span>
        <span className={`w-19 flex-none text-right ${HEAD}`}>Вызывался</span>
      </div>

      {awaitingData(store) ? (
        <TableSkeleton rows={10} columns={3} />
      ) : store.isEmpty ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={mdiWrenchOutline}
            title="Инструментов пока нет"
            description="Встроенные инструменты регистрируются при запуске, инструменты MCP-серверов — после подключения сервера."
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={mdiMagnify}
            title="Ничего не найдено"
            description="Под выбранные фильтры не подходит ни один инструмент."
          />
        </div>
      ) : (
        <ScrollArea className="flex min-h-0 flex-1 flex-col">
          <ul aria-label="Инструменты" className="m-0 flex list-none flex-col gap-2 px-2 py-2">
            {rows.map((tool) => {
              const tier = effectiveTier(tool);
              const dimmed = tier === "off" || !tool.available;
              return (
                <li key={tool.id}>
                  <Floating anchor="bottom-left" fixOnClick className="block w-full">
                    <Floating.Trigger className="flex w-full cursor-pointer items-center gap-3 rounded-card bg-tile px-3.75 py-2.5 hover:bg-main-700 focus-within:bg-main-700">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <button
                          type="button"
                          aria-label={`Сведения об инструменте ${tool.key}`}
                          className={`flex min-w-0 flex-1 flex-col rounded-control text-left focus-visible:outline-2 focus-visible:outline-accent-dark ${dimmed ? "opacity-55" : ""}`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-mono text-[12.5px] font-medium text-main-50">
                              {tool.key}
                            </span>
                          </span>
                          <span className="truncate text-[11px] text-main-400">
                            {tool.description.length > 0
                              ? tool.description
                              : tool.destructive
                                ? "Разрушающее действие."
                                : tool.displayName}
                          </span>
                        </button>
                        <ToolStatusIndicator
                          tool={tool}
                          server={
                            tool.source === "mcp"
                              ? (store.servers.find((server) => server.id === tool.sourceRef) ??
                                null)
                              : null
                          }
                        />
                      </div>
                      <span className={`flex w-26 flex-none ${dimmed ? "opacity-55" : ""}`}>
                        <Chip tone={tool.source === "builtin" ? "accent" : "neutral"}>
                          <span className="max-w-22 truncate">{sourceLabel(tool, groups)}</span>
                        </Chip>
                      </span>
                      <span className="flex w-18.5 flex-none">
                        <ToolTierButton
                          tier={tier}
                          toolName={tool.key}
                          disabled={store.isBusy(tool.id)}
                          onChange={(nextTier) => void store.setTier(tool.id, nextTier)}
                        />
                      </span>
                      <span
                        className={`w-19 flex-none text-right font-mono text-[11px] text-main-500 ${dimmed ? "opacity-55" : ""}`}
                      >
                        {formatLastUsed(tool.lastUsedAt, store.now)}
                      </span>
                    </Floating.Trigger>
                    <ToolRowDetails store={store} tool={tool} />
                  </Floating>
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      )}
    </section>
  );
}

export default observer(ToolTable);
