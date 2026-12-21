import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "../../app/routes";
import { useStore } from "../../stores/useStore";
import TextInput from "../../ui/atoms/TextInput";
import Alert from "../../ui/molecules/Alert";
import { PaneSkeleton } from "../../ui/organisms/PageSkeletons";
import { accessRows, accessTier } from "./toolAccessTier";

const labels = { auto: "Автоматически", ask: "Требуется проверка", off: "Запрещено" };
function scopeLabel(scope: string) {
  if (scope === "global") return "Общее правило";
  return scope
    .replace(/^skill:/u, "Навык · ")
    .replace(/^site:/u, "Сайт · ")
    .replace(/^app:/u, "Приложение · ")
    .replace(/^scenario:/u, "Сценарий · ");
}

function ToolAccess() {
  const { permissions, tools } = useStore();
  const [query, setQuery] = useState("");
  useEffect(() => {
    void tools.load();
  }, [tools]);
  if (tools.error) return <Alert>{tools.error}</Alert>;
  if (!tools.loaded || permissions.loading) return <PaneSkeleton />;
  const grants = permissions.access?.tools ?? [];
  const global = new Map(
    grants.filter((grant) => grant.scope === "global").map((grant) => [grant.tool, grant.tier]),
  );
  const registry = new Map(tools.tools.map((tool) => [tool.key, tool]));
  const search = query.trim().toLocaleLowerCase("ru-RU");
  const rows = accessRows(tools.tools, grants).filter((grant) =>
    [grant.tool, grant.displayName, scopeLabel(grant.scope)].some((value) =>
      value.toLocaleLowerCase("ru-RU").includes(search),
    ),
  );

  return (
    <section className="mx-auto flex w-full max-w-240 flex-col gap-4">
      <p className="text-sm text-main-300">
        Для каждой области показано самое строгое из её правил, общего правила и настроек
        инструмента. При вызове дополнительно учитываются режим доступа и ограничения задачи.
        Изменить общие настройки можно в разделе{" "}
        <Link className="underline" to={ROUTES.tools}>
          «Инструменты»
        </Link>
        .
      </p>
      <TextInput
        preset="search"
        aria-label="Поиск по инструментам и областям доступа"
        placeholder="Инструмент, навык, сайт или сценарий…"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {rows.length === 0 ? (
        <p className="text-sm text-main-300">{search ? "Совпадений нет" : "Нет инструментов"}</p>
      ) : null}
      <ul className="divide-y divide-main-700">
        {rows.map((grant) => {
          const tool = registry.get(grant.tool);
          const tier = accessTier(tool, global.get(grant.tool), grant.tier);
          const reason = !tool
            ? "Нет в реестре"
            : !tool.available
              ? "Недоступен"
              : !tool.enabled
                ? "Выключен"
                : tool.tier !== grant.tier && tool.tier === tier
                  ? "Настройка инструмента"
                  : tier !== grant.tier
                    ? global.has(grant.tool)
                      ? "Общее правило"
                      : "По умолчанию"
                    : grant.scope === "global" && !global.has(grant.tool)
                      ? "По умолчанию"
                      : scopeLabel(grant.scope);
          return (
            <li key={grant.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <div className="min-w-0 wrap-anywhere">
                <div className="font-semibold text-main-50">{grant.displayName || grant.tool}</div>
                <div className="text-xs text-main-300">
                  {grant.tool} · {scopeLabel(grant.scope)}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold text-main-50">
                  {tier === null ? "Не определено" : labels[tier]}
                </div>
                {reason !== scopeLabel(grant.scope) ? (
                  <div className="text-xs text-main-300">{reason}</div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default observer(ToolAccess);
