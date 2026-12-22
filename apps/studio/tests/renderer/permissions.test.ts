import { describe, expect, test } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import {
  AppErrorCode,
  contract,
  type Contract,
  type ConversationId,
  type FolderGrantDto,
  type FolderGrantId,
} from "@zvs/shared";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import { createFakeClock } from "../../../../test/helpers/fakeClock.ts";
import { accessRows, accessTier } from "../../src/renderer/features/permissions/toolAccessTier";
import PermissionsStore from "../../src/renderer/features/permissions/PermissionsStore.ts";
import {
  ALREADY_REVOKED,
  LOAD_ERROR,
  boundLabel,
  lastUsedLabel,
  revokeConsequence,
} from "../../src/renderer/features/permissions/permissionsPresentation.ts";

const CHAT = "0199dd11-2222-7111-8111-000000000001" as ConversationId;

test("registered tools keep a default row until a global grant exists", () => {
  const tools = [
    { key: "docs.read", displayName: "Docs" },
    { key: "app.open", displayName: "App" },
  ];
  const grant = {
    id: "1",
    tool: "docs.read",
    displayName: "Docs",
    scope: "skill:test",
    tier: "auto",
  } as const;
  const rows = accessRows(tools, [grant]);
  expect(rows.map(({ tool, tier }) => [tool, tier])).toEqual([
    ["app.open", "ask"],
    ["docs.read", "ask"],
    ["docs.read", "auto"],
  ]);
  expect(accessRows(tools, [{ ...grant, scope: "global" }])).toHaveLength(2);
});

function id(n: number): FolderGrantId {
  return `0199dd11-6666-7111-8111-${String(n).padStart(12, "0")}` as FolderGrantId;
}

function grant(n: number, overrides: Partial<FolderGrantDto> = {}): FolderGrantDto {
  return {
    id: id(n),
    path: `D:\\work\\project-${String(n)}`,
    scope: "always",
    conversation: null,
    boundConversations: [],
    grantedAt: 1_000,
    lastUsedAt: null,
    ...overrides,
  };
}

function setup(grants: FolderGrantDto[]) {
  const bridge = createFakeBridge<Contract>();
  let stored = [...grants];
  bridge
    .handle("folders.list", () => stored)
    .handle("folders.revoke", ({ id: revoked }) => {
      stored = stored.filter((item) => item.id !== revoked);
    });
  const clock = createFakeClock();
  const store = new PermissionsStore(createIpcClient(contract, bridge), { clock });
  return { bridge, clock, store };
}

describe("PermissionsStore", () => {
  test("splits grants into lasting and dialog sections and filters by path or chat", async () => {
    const { store } = setup([
      grant(1),
      grant(2, {
        scope: "conversation",
        conversation: { id: CHAT, title: "Отчёт" },
        path: "D:\\docs\\report",
      }),
    ]);
    await store.load();
    expect(store.always.map((item) => item.id)).toEqual([id(1)]);
    expect(store.dialog.map((item) => item.id)).toEqual([id(2)]);
    expect(store.selectedId).toBe(id(1));
    store.setQuery("отчёт");
    expect(store.visible.map((item) => item.id)).toEqual([id(2)]);
    store.setQuery("PROJECT");
    expect(store.visible.map((item) => item.id)).toEqual([id(1)]);
  });

  test("revoking reloads the list and moves the selection", async () => {
    const { bridge, store } = setup([grant(1), grant(2)]);
    await store.load();
    await store.revoke(id(1));
    expect(bridge.calls.filter((call) => call.channel === "folders.revoke")).toEqual([
      { channel: "folders.revoke", payload: { id: id(1) } },
    ]);
    expect(store.grants.map((item) => item.id)).toEqual([id(2)]);
    expect(store.selectedId).toBe(id(2));
    expect(store.revoking).toBe(false);
    expect(store.error).toBeNull();
  });

  test("an already revoked grant is reported by code and dropped on reload", async () => {
    const { bridge, store } = setup([grant(1)]);
    await store.load();
    bridge
      .fail("folders.revoke", AppErrorCode.NOT_FOUND, "Разрешение не найдено")
      .handle("folders.list", () => []);
    await store.revoke(id(1));
    expect(store.error).toBe(ALREADY_REVOKED);
    expect(store.isEmpty).toBe(true);
    expect(store.selectedId).toBeNull();
  });

  test("a failed load keeps the previous list and reports it", async () => {
    const { bridge, store } = setup([grant(1)]);
    await store.load();
    bridge.fail("folders.list", AppErrorCode.DB_ERROR, "db");
    await store.load();
    expect(store.error).toBe(LOAD_ERROR);
    expect(store.grants).toHaveLength(1);
  });

  test("labels read the clock the store was given", async () => {
    const { clock, store } = setup([grant(1, { lastUsedAt: 0 })]);
    clock.set(5 * 60_000);
    await store.load();
    expect(lastUsedLabel(store.grants[0]!, store.now)).toBe("Использовано 5 м назад");
    expect(lastUsedLabel(grant(2), store.now)).toBe("Не использовалось");
  });
});

test("the revoke confirmation names the folder and what happens to bound chats", () => {
  const bound = grant(1, {
    boundConversations: [
      { id: CHAT, title: "A" },
      { id: "0199dd11-2222-7111-8111-000000000002" as ConversationId, title: "B" },
    ],
  });
  expect(boundLabel(bound)).toBe("Рабочая папка: 2 диалога");
  expect(revokeConsequence(bound)).toContain(bound.path);
  expect(revokeConsequence(bound)).toContain("Привязанные диалоги сохранят");
  expect(revokeConsequence(grant(3))).toBe(`Доступ к папке ${grant(3).path} будет закрыт.`);
});

test("tool access reflects the most restrictive applicable tier", () => {
  const tool = { enabled: true, available: true, tier: "auto" } as const;
  expect(accessTier(tool, "auto", "auto")).toBe("auto");
  expect(accessTier(tool, undefined, "auto")).toBe("ask");
  expect(accessTier(tool, "auto", "off")).toBe("off");
  expect(accessTier({ ...tool, tier: "ask" }, "auto", "auto")).toBe("ask");
  expect(accessTier({ ...tool, enabled: false }, "auto", "auto")).toBe("off");
  expect(accessTier({ ...tool, available: false }, "auto", "auto")).toBe("off");
  expect(accessTier(undefined, "auto", "auto")).toBeNull();
});
