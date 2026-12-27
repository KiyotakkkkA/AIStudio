import { PROVIDER_CAPABILITIES } from "@zvs/shared";
import { openEntry } from "../features/chat/explorer/openEntry";
import { accountPath, pluginPath } from "../features/plugins/pluginRoutes";
import type WorkshopStore from "../features/workshop/WorkshopStore";
import { serviceTerms, WORKSHOP_CATALOG } from "../features/workshop/workshopServices";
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

export function workshopSearchEntries(workshop: WorkshopStore): SearchEntry[] {
  return WORKSHOP_CATALOG.flatMap((section) =>
    section.services.map((service) =>
      entity(
        "service",
        service.id,
        service.label,
        ROUTES.workshop,
        serviceTerms(section, service),
        () => workshop.selectService(service.id),
      ),
    ),
  );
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
      (await ipc.call("chat.conversations.list", undefined))
        .filter(({ archived }) => !archived)
        .map(({ id, title }) => ({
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

export function quickActions(store: RootStore): SearchEntry[] {
  const action = (key: string, label: string, path: string, select: () => void): SearchEntry => ({
    key: "action:" + key,
    kind: "action",
    label,
    target: { type: "entity", path, select },
  });
  return [
    action("chat", "Создать диалог", ROUTES.chat, () => store.chat.requestNewChat()),
    action("provider", "Создать провайдера", ROUTES.providers, () =>
      store.providers.requestCreate(),
    ),
    action("secret", "Создать секрет", ROUTES.secrets, () => store.secrets.requestCreate()),
  ];
}

// Only enumerate on explicit @ searches. Stop immediately when the palette closes.
export async function listWorkspaceFiles(
  store: RootStore,
  signal: AbortSignal,
  publish: (files: SearchEntry[], partial: boolean) => void,
) {
  const { chat, viewer, ipc } = store;
  const id = chat.explorerOwner,
    folder = chat.workingFolder;
  if (!id || !folder) return;
  const paths = [""];
  const visited = new Set(paths);
  const files: SearchEntry[] = [];
  let partial = false;
  for (let i = 0; i < paths.length && !signal.aborted; i++) {
    const path = paths[i]!;
    const listing = await ipc.call("workspace.list", { id, path }).catch(() => null);
    if (signal.aborted || chat.explorerOwner !== id || chat.workingFolder !== folder) return;
    if (!listing || listing.truncated) partial = true;
    for (const entry of listing?.entries ?? []) {
      if (entry.kind === "folder") {
        if (!entry.ignored && entry.name !== ".git" && !visited.has(entry.path)) {
          visited.add(entry.path);
          paths.push(entry.path);
        }
        continue;
      }
      files.push({
        key: "file:" + entry.path,
        kind: "file",
        label: entry.name,
        detail: entry.path,
        aliases: [entry.path],
        target: {
          type: "action",
          run: () => {
            if (chat.explorerOwner !== id || chat.workingFolder !== folder) return;
            chat.openPanel("files");
            void chat.explorer.show(id).then(() => {
              if (
                chat.explorerOwner === id &&
                chat.workingFolder === folder &&
                chat.isPanelShown("files")
              )
                return openEntry(chat.explorer, viewer, folder, entry);
            });
          },
        },
      });
    }
    if (i === 0 || i % 25 === 0) publish([...files], partial);
  }
  if (!signal.aborted) publish(files, partial);
}
