import { Accordion, Floating } from "@kiyotakkkka/zvs-uikit-lib";
import { useState } from "react";
import type { ToolDto } from "@zvs/shared";
import { Link } from "react-router-dom";
import { ROUTES } from "../../app/routes";
import ToolAccess from "../permissions/ToolAccess";
import SchemaView from "./SchemaView";
import type ToolStore from "./ToolStore";
import type { Unavailability } from "./toolPresentation";
import ToolStatusIndicator from "./ToolStatusIndicator";

export default function ToolRowDetails({
  store,
  tool,
  problem,
}: {
  readonly store: ToolStore;
  readonly tool: ToolDto;
  readonly problem: Unavailability | null;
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
          {problem === null ? null : (
            <section className="flex items-start gap-2 border-t border-line px-3.5 py-2">
              <span aria-hidden="true">
                <ToolStatusIndicator problem={problem} />
              </span>
              <div className="min-w-0 pt-1 text-xs">
                <h3 className="m-0 font-medium text-main-100">{problem.title}</h3>
                {problem.detail === null ? null : (
                  <p className="m-0 mt-1 wrap-anywhere text-main-400">{problem.detail}</p>
                )}
                {tool.source === "mcp" ? (
                  <Link
                    to={ROUTES.connections}
                    className="mt-1.5 inline-block text-[11.5px] font-medium text-accent-medium hover:underline"
                  >
                    Открыть «Коннекторы»
                  </Link>
                ) : null}
              </div>
            </section>
          )}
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
