import assert from "node:assert/strict";
import { test } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import {
  AppError,
  AppErrorCode,
  contract,
  type Contract,
  type SecretDto,
  type SecretId,
  type SecretSummaryDto,
} from "@zvs/shared";
import { NAME_REQUIRED } from "../../src/renderer/features/secrets/errorCopy.ts";
import { SecretStore } from "../../src/renderer/features/secrets/SecretStore.ts";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";

const OLLAMA = "0199aa11-1111-7111-8111-000000000001" as SecretId;
const OPENROUTER = "0199aa11-1111-7111-8111-000000000002" as SecretId;
const CREATED = "0199aa11-1111-7111-8111-000000000003" as SecretId;

function summary(overrides: Partial<SecretSummaryDto> & { id: SecretId }): SecretSummaryDto {
  return {
    name: "Ollama — личный",
    hint: "osk_live_••••4f2a",
    tags: ["llm"],
    usageCount: 2,
    rotationStatus: "ok",
    rotatesAt: null,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function detail(base: SecretSummaryDto): SecretDto {
  return { ...base, note: null };
}

function storeWith(summaries: SecretSummaryDto[]) {
  const bridge = createFakeBridge<Contract>();
  bridge.handle("secrets.list@2", () => summaries);
  bridge.handle("secrets.get@2", ({ id }) => {
    const found = summaries.find((secret) => secret.id === id);
    if (found === undefined) throw new AppError(AppErrorCode.NOT_FOUND, "Секрет не найден");
    return detail(found);
  });
  return { bridge, store: new SecretStore(createIpcClient(contract, bridge)) };
}

test("creation requested during initial load opens the form on the secrets tab", async () => {
  const { store } = storeWith([]);
  store.setTab("access");
  const loading = store.load();
  store.requestCreate();
  await loading;
  assert.equal(store.tab, "secrets");
  assert.ok(store.form);
  assert.equal(store.selectedId, null);
});

test("load fetches the list", async () => {
  const rows = [summary({ id: OLLAMA }), summary({ id: OPENROUTER, name: "OpenRouter" })];
  const { bridge, store } = storeWith(rows);

  await store.load();

  assert.equal(store.loaded, true);
  assert.equal(store.loading, false);
  assert.equal(store.total, 2);

  assert.equal(bridge.calls.filter((call) => call.channel === "secrets.list@2").length, 1);
});

test("a failing host leaves the page usable and shows mapped copy", async () => {
  const bridge = createFakeBridge<Contract>();
  bridge.fail("secrets.list@2", AppErrorCode.DB_ERROR, "raw host text");
  const store = new SecretStore(createIpcClient(contract, bridge));

  await store.load();

  assert.equal(store.loaded, true);
  assert.equal(store.error, "Сбой локальной базы данных.");
  assert.notEqual(store.error, "raw host text");
});

test("search narrows the list by name and tags", async () => {
  const { store } = storeWith([
    summary({ id: OLLAMA }),
    summary({
      id: OPENROUTER,
      name: "OpenRouter — main",
      tags: ["cloud"],
    }),
  ]);
  await store.load();

  store.setQuery("main");
  assert.deepEqual(
    store.visible.map((secret) => secret.id),
    [OPENROUTER],
  );
});

test("selecting a secret loads its detail and builds a clean form", async () => {
  const { store } = storeWith([summary({ id: OLLAMA })]);
  await store.load();

  await store.select(OLLAMA);

  assert.equal(store.selectedId, OLLAMA);
  assert.notEqual(store.form, null);
  assert.equal(store.form?.name, "Ollama — личный");
  assert.equal(store.form?.dirty, false);
  assert.equal(store.form?.isNew, false);
});

test("a dirty form defers the next selection until the discard is confirmed", async () => {
  const rows = [summary({ id: OLLAMA }), summary({ id: OPENROUTER, name: "OpenRouter" })];
  const { store } = storeWith(rows);
  await store.load();
  await store.select(OLLAMA);
  store.form?.setName("Изменено");

  store.requestSelect(OPENROUTER);
  assert.deepEqual(store.pending, { kind: "select", id: OPENROUTER });
  assert.equal(store.selectedId, OLLAMA);

  store.confirmPending();
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(store.pending, null);
  assert.equal(store.selectedId, OPENROUTER);
});

test("create adds the secret to the list and selects it", async () => {
  const rows = [summary({ id: OLLAMA })];
  const { bridge, store } = storeWith(rows);
  bridge.handle("secrets.create@2", (input) => detail(summary({ id: CREATED, name: input.name })));
  await store.load();
  store.startCreate();
  store.form?.setName("Создать ключ");
  store.form?.setValue("osk_live_value");

  const saved = await store.submit();

  assert.equal(saved, true);
  assert.equal(store.total, 2);
  assert.equal(store.selectedId, CREATED);
  assert.equal(store.form?.dirty, false);
  const call = bridge.calls.find((entry) => entry.channel === "secrets.create@2");
  assert.equal((call?.payload as { name: string }).name, "Создать ключ");
});

test("a validation failure from the host lands on the field, not in a banner", async () => {
  const { bridge, store } = storeWith([summary({ id: OLLAMA })]);
  bridge.handle("secrets.create@2", () => {
    throw new AppError(AppErrorCode.VALIDATION_FAILED, "raw host text", {
      details: {
        field: "name",
      },
    });
  });
  await store.load();
  store.startCreate();
  store.form?.setName("Ключ");
  store.form?.setValue("osk_live_value");

  const saved = await store.submit();

  assert.equal(saved, false);
  assert.equal(store.form?.errorOf("name"), NAME_REQUIRED);
  assert.equal(store.form?.banner, null);
});

test("deleting a used secret raises the conflict dialog with its consumers", async () => {
  const { bridge, store } = storeWith([summary({ id: OLLAMA })]);
  bridge.handle("secrets.remove", () => {
    throw new AppError(AppErrorCode.CONFLICT, "raw host text", {
      details: { secretId: OLLAMA, consumers: [{ kind: "provider", id: "provider-1" }] },
    });
  });
  await store.load();
  await store.select(OLLAMA);

  const removed = await store.removeSelected();

  assert.equal(removed, false);
  assert.equal(store.total, 1);
  assert.equal(store.error, null);
  assert.deepEqual(store.conflict?.consumers, [{ kind: "provider", id: "provider-1" }]);

  store.dismissConflict();
  assert.equal(store.conflict, null);
});

test("deleting an unused secret drops it from the list and clears the form", async () => {
  const { bridge, store } = storeWith([summary({ id: OLLAMA })]);
  bridge.handle("secrets.remove", ({ id }) => ({ id, removed: true as const }));
  await store.load();
  await store.select(OLLAMA);

  const removed = await store.removeSelected();

  assert.equal(removed, true);
  assert.equal(store.total, 0);
  assert.equal(store.form, null);
  assert.equal(store.selectedId, null);
});

test("duplicating copies the configuration into a new form that still needs the value", async () => {
  const rows = [summary({ id: OLLAMA, tags: ["llm", "prod"] })];
  const { bridge, store } = storeWith(rows);
  bridge.handle("secrets.create@2", (input) => detail(summary({ id: CREATED, name: input.name })));
  await store.load();
  await store.select(OLLAMA);

  store.requestDuplicate();

  const form = store.form;
  assert.notEqual(form, null);
  assert.equal(form?.isNew, true);
  assert.equal(form?.dirty, true);
  assert.equal(form?.name, "Ollama — личный (копия)");
  assert.deepEqual(form?.tags, ["llm", "prod"]);
  assert.equal(form?.value, "");
  assert.equal(store.selectedId, null);
  assert.equal(await store.submit(), false);

  form?.setValue("osk_live_other");
  assert.equal(await store.submit(), true);
  const call = bridge.calls.find((entry) => entry.channel === "secrets.create@2");
  assert.deepEqual(call?.payload, {
    ...form?.toCreateInput(),
    value: "osk_live_other",
    name: "Ollama — личный (копия)",
  });
  assert.equal(store.selectedId, CREATED);
});

test("duplicating over unsaved edits waits for the discard to be confirmed", async () => {
  const { store } = storeWith([summary({ id: OLLAMA })]);
  await store.load();
  await store.select(OLLAMA);
  store.form?.setName("Изменено");

  store.requestDuplicate();
  assert.deepEqual(store.pending, { kind: "duplicate" });
  assert.equal(store.form?.isNew, false);

  store.confirmPending();
  assert.equal(store.form?.isNew, true);
  assert.equal(store.form?.name, "Ollama — личный (копия)");
});
