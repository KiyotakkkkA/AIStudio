import { Accordion, Floating } from "@kiyotakkkka/zvs-uikit-lib";
import { useState } from "react";
import type { ToolDto } from "@zvs/shared";
import ToolAccess from "../permissions/ToolAccess";
import SchemaView from "./SchemaView";
import type ToolStore from "./ToolStore";

export default function ToolRowDetails({
  store,
  tool,
}: {
  readonly store: ToolStore;
  readonly tool: ToolDto;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Floating.Content
      rounded=""
      aria-label={tool.displayName}
      onToggle={(event) => {
        if (event.target === event.currentTarget) setOpen(event.newState === "open");
      }}
      className="w-96 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-main-900 shadow-pop"
    >
      {open ? (
        <div className="max-h-[min(26rem,65vh)] overflow-auto">
          <div className="px-3.5 py-2.5">
            <h2 className="m-0 font-mono text-[13px] font-semibold wrap-anywhere text-main-50">
              {tool.key}
            </h2>
            {tool.displayName === tool.key ? null : (
              <p className="m-0 mt-0.5 text-xs text-main-200">{tool.displayName}</p>
            )}
            {tool.description.length === 0 ? null : (
              <p className="m-0 mt-1 text-xs text-main-400">{tool.description}</p>
            )}
          </div>
          <section className="border-t border-line px-3.5 py-2">
            <h3 className="m-0 mb-0.5 text-[11px] font-semibold text-main-400">Сводка доступа</h3>
            <ToolAccess store={store} tool={tool} />
          </section>
          <Accordion preset="ghost" className="border-t border-line px-3.5">
            <Accordion.Summary className="min-h-8 w-full gap-1.5 px-0 text-left text-xs font-medium text-main-200 hover:text-main-50">
              Входная схема
            </Accordion.Summary>
            <Accordion.Content className="pb-2.5">
              <SchemaView schema={tool.inputSchema} />
            </Accordion.Content>
          </Accordion>
        </div>
      ) : null}
    </Floating.Content>
  );
}
