import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import type { AccessListDto, ToolDto } from "@zvs/shared";
import type ToolStore from "../tools/ToolStore";
import { accessRows, accessTier } from "./toolAccessTier";

const LABELS = { auto: "Автоматически", ask: "Требуется проверка", off: "Запрещено" };

type Grants = AccessListDto["tools"];
type AccessState = { status: "loading" | "failed" } | { status: "ready"; grants: Grants };

function scopeLabel(scope: string) {
  if (scope === "global") return "Общий доступ";
  return scope
    .replace(/^skill:/u, "Навык · ")
    .replace(/^site:/u, "Сайт · ")
    .replace(/^app:/u, "Приложение · ")
    .replace(/^scenario:/u, "Сценарий · ");
}

export default observer(function ToolAccess({
  store,
  tool,
}: {
  readonly store: ToolStore;
  readonly tool: ToolDto;
}) {
  const [state, setState] = useState<AccessState>({ status: "loading" });
  useEffect(() => {
    let active = true;
    void store.listAccess().then(
      (grants) => {
        if (active) setState({ status: "ready", grants });
      },
      () => {
        if (active) setState({ status: "failed" });
      },
    );
    return () => {
      active = false;
    };
  }, [store]);
  if (state.status !== "ready") {
    return (
      <p role="status" className="m-0 text-xs text-main-400">
        {state.status === "loading" ? "Загрузка…" : "Не удалось загрузить сводку доступа."}
      </p>
    );
  }
  const grants = state.grants.filter((grant) => grant.tool === tool.key);
  const global = grants.find((grant) => grant.scope === "global")?.tier;
  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {accessRows([tool], grants).map((grant) => {
        const tier = accessTier(tool, global, grant.tier);
        const reason = !tool.available
          ? "Инструмент недоступен"
          : !tool.enabled
            ? "Инструмент выключен"
            : tier !== grant.tier
              ? tier === tool.tier
                ? "Настройка инструмента"
                : "Общее правило"
              : null;
        return (
          <li key={grant.id} className="flex items-start justify-between gap-3 py-1.5 text-xs">
            <span className="min-w-0 font-medium wrap-anywhere text-main-200">
              {scopeLabel(grant.scope)}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5 text-main-100">
              <span className="font-medium">{tier === null ? "Не определено" : LABELS[tier]}</span>
              {reason === null ? null : <span className="text-[11px] text-main-400">{reason}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
});
