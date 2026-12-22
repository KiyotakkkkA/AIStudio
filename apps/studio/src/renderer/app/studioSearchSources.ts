import { PROVIDER_CAPABILITIES } from "@zvs/shared";
import { accountPath, pluginPath } from "../features/plugins/pluginRoutes";
import type { RootStore } from "../stores/RootStore";
import { visibleNavGroups } from "./navigation";
import { ROUTES } from "./routes";
import { CHANGELOG_TITLE } from "./titleBarCopy";
import type { SearchEntry, SearchKind, SearchSource } from "./studioSearchModel";

export function appSearchPages(browser: boolean): SearchEntry[] {
  return [
    ...visibleNavGroups(browser).flatMap(({ items }) => items),
    { id: "profile", label: "Профиль", path: ROUTES.profile },
    { id: "changelog", label: CHANGELOG_TITLE, path: ROUTES.changelog },
  ].flatMap(({ id, label, path }) =>
    path === undefined
      ? []
      : [{ key: `page:${id}`, kind: "page", label, target: { type: "route", path } }],
  );
}

function entity(
  kind: SearchKind,
  id: string,
  label: string,
  path: string,
  aliases: readonly string[] = [],
  select?: () => void,
): SearchEntry {
  return {
    key: `${kind}:${id}`,
    kind,
    label,
    aliases,
    target: select ? { type: "entity", path, select } : { type: "route", path },
  };
}

export function studioSearchSources(store: RootStore): SearchSource[] {
  const { ipc, tools, secrets, providers, skills, connections } = store;
  return [
    async () =>
      (await ipc.call("tools.list", { includeUnavailable: true })).map(
        ({ id, displayName, key, description }) =>
          entity("tool", id, displayName, ROUTES.tools, [key, description], () =>
            tools.reveal(id, key),
          ),
      ),
    async () =>
      (await ipc.call("secrets.list@2", {})).map(({ id, name, tags }) =>
        entity("secret", id, name, ROUTES.secrets, tags, () => {
          secrets.setQuery("");
          secrets.requestSelect(id);
        }),
      ),
    async () =>
      (await ipc.call("providers.list", {})).map(({ id, name, kind, capabilities }) =>
        entity("provider", id, name, ROUTES.providers, [kind], () => {
          const capability = capabilities.includes(providers.capability)
            ? providers.capability
            : (PROVIDER_CAPABILITIES.find((item) => capabilities.includes(item)) ?? "text");
          providers.reveal(id, capability);
        }),
      ),
    async () =>
      (await ipc.call("chat.conversations.list", undefined)).map(({ id, title }) => ({
        key: `conversation:${id}`,
        kind: "conversation",
        label: title,
        target: { type: "conversation", id },
      })),
    async () =>
      (await ipc.call("skills.list", undefined)).map(({ id, name, key, description }) =>
        entity("skill", id, name || key, ROUTES.skills, [key, description], () => {
          skills.setQuery("");
          skills.requestSelect(id);
        }),
      ),
    async () =>
      (await ipc.call("integrations.kinds", undefined)).map(({ kind, label }) =>
        entity("plugin", `kind:${kind}`, label, pluginPath(kind), [kind]),
      ),
    async () =>
      (await ipc.call("integrations.list", undefined)).map(({ kind, id, name }) =>
        entity("plugin", id, name, accountPath(kind, id), [kind]),
      ),
    async () =>
      (await ipc.call("mcp.list", undefined)).map(({ id, name, namespace }) =>
        entity("connector", id, name, ROUTES.connections, [namespace], () => {
          connections.setQuery("");
          connections.requestSelect(id);
        }),
      ),
  ];
}
