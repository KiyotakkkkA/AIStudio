import assert from "node:assert/strict";
import { test } from "vitest";
import { CreateProviderInput, type ProbeResultDto } from "@zvs/shared";
import {
  ProviderFormVm,
  ZAI_WEB_DEFAULT_TIMEOUT_SECONDS,
} from "../../src/renderer/features/providers/ProviderFormVm.ts";
import { ACCOUNTS, ADAPTERS, provider, SECRET } from "./providerFixtures.ts";

function formFor(existing = false): ProviderFormVm {
  return new ProviderFormVm({
    adapters: ADAPTERS,
    accounts: ACCOUNTS,
    capability: "text",
    provider: existing ? provider() : null,
  });
}

test("multiple model selections round-trip and can all be cleared", () => {
  const vm = formFor(true);
  vm.toggleModel("gpt-oss:120b");
  vm.toggleModel("qwen3-coder:480b");
  assert.equal(vm.dirty, true);
  const settings = vm.toUpdateInput().settings;
  assert.deepEqual(settings?.selectedModelIds, ["gpt-oss:120b", "qwen3-coder:480b"]);
  const restored = new ProviderFormVm({
    adapters: ADAPTERS,
    accounts: ACCOUNTS,
    capability: "text",
    provider: provider({ settings }),
  });
  assert.equal(restored.dirty, false);
  restored.toggleModel("gpt-oss:120b");
  assert.deepEqual(restored.selectedModelIds, ["qwen3-coder:480b"]);
  restored.toggleModel("qwen3-coder:480b");
  assert.deepEqual(restored.toUpdateInput().settings?.selectedModelIds, []);
});

test("an old default becomes the initial selection unless an explicit selection exists", () => {
  const saved = provider();
  saved.defaultModelId = saved.models[0]!.id;
  const options = { adapters: ADAPTERS, accounts: ACCOUNTS, capability: "text" as const };
  assert.deepEqual(new ProviderFormVm({ ...options, provider: saved }).selectedModelIds, [
    "gpt-oss:120b",
  ]);
  saved.settings.selectedModelIds = [];
  assert.deepEqual(new ProviderFormVm({ ...options, provider: saved }).selectedModelIds, []);
});

const OK_PROBE: ProbeResultDto = {
  providerId: null,
  outcome: { kind: "ok", latencyMs: 412, live: true, models: [] },
  status: "ok",
  statusDetail: null,
  checkedAt: 1_700_000_000_000,
  provider: null,
};

test("editing the base URL clears a stale probe result", () => {
  const vm = formFor(true);
  vm.setProbeResult(OK_PROBE);
  assert.notEqual(vm.probeResult, null);

  vm.setBaseUrl("https://ollama.com/api/v2");

  assert.equal(vm.probeResult, null);
});

test("editing a sampling slider keeps a probe result — it says nothing about the wire", () => {
  const vm = formFor(true);
  vm.setProbeResult(OK_PROBE);

  vm.setSetting("temperature", 1.1);

  assert.notEqual(vm.probeResult, null);
});

test("switching the secret or the auth mode clears the probe result too", () => {
  const vm = formFor(true);
  vm.setProbeResult(OK_PROBE);
  vm.setSecretId(null);
  assert.equal(vm.probeResult, null);

  vm.setSecretId(SECRET);
  vm.setProbeResult(OK_PROBE);
  vm.setAdapter("qwen-web");
  assert.equal(vm.probeResult, null);
});

test("Qwen web uses a ten-minute default request timeout while other providers keep one minute", () => {
  const vm = formFor();
  assert.equal(vm.settingOf("timeoutSeconds"), 60);

  vm.setAdapter("qwen-web");
  assert.equal(vm.settingOf("timeoutSeconds"), 600);

  vm.setSetting("timeoutSeconds", 180);
  assert.equal(vm.settingOf("timeoutSeconds"), 180);
});

test("Z.ai web uses the same ten-minute default request timeout as Qwen web", () => {
  const vm = formFor();
  vm.setAdapter("zai-web");
  assert.equal(vm.settingOf("timeoutSeconds"), ZAI_WEB_DEFAULT_TIMEOUT_SECONDS);
  assert.equal(ZAI_WEB_DEFAULT_TIMEOUT_SECONDS, 600);
});

test("settings round-trip through the form untouched", () => {
  const vm = formFor(true);

  assert.equal(vm.settingOf("temperature"), 0.4);
  assert.equal(vm.isSettingExplicit("topK"), false);
  assert.deepEqual(vm.toUpdateInput().settings, {
    selectedModelIds: [],
    temperature: 0.4,
    maxOutputTokens: 2048,
  });

  vm.setSetting("topP", 0.8);
  assert.deepEqual(vm.toUpdateInput().settings, {
    selectedModelIds: [],
    temperature: 0.4,
    maxOutputTokens: 2048,
    topP: 0.8,
  });
});

test("OpenAI-compatible connections accept a local endpoint without an API key", () => {
  const vm = formFor();

  assert.equal(vm.validate(), false);
  assert.equal(vm.errorOf("name"), "Укажите название подключения.");

  vm.setName("Ollama");
  vm.setBaseUrl("http://localhost:11434/v1");

  assert.equal(vm.validate(), true);
  assert.equal(CreateProviderInput.safeParse(vm.toCreateInput()).success, true);
});

test("a malformed base URL is refused before the host sees it", () => {
  const vm = formFor();
  vm.setName("Ollama");
  vm.setSecretId(SECRET);
  vm.setBaseUrl("ollama.com/api");

  assert.equal(vm.validate(), false);
  assert.equal(vm.errorOf("baseUrl"), "Нужен полный адрес, например https://host/api.");
});

test("an account-only family disables the API-key segment and switches the mode", () => {
  const vm = formFor();
  vm.setAdapter("qwen-web");

  assert.equal(vm.authMode, "account");
  assert.equal(
    vm.authModeDisabledReason("api"),
    "Семейство qwen-web работает только через привязанный аккаунт.",
  );
  assert.equal(vm.authModeDisabledReason("account"), null);

  assert.notEqual(vm.authModeDisabledReason("api"), null);
  assert.equal(vm.authMode, "account");
});

test("a family the host declares but has not wired up is refused", () => {
  // Every registered family is implemented today; the guard must still hold when one is not.
  const stub = ADAPTERS.map((entry) =>
    entry.family === "qwen-web" ? { ...entry, implemented: false } : entry,
  );
  const vm = new ProviderFormVm({
    adapters: stub,
    accounts: ACCOUNTS,
    capability: "text",
    provider: null,
  });
  vm.setName("Qwen");
  vm.setSecretId(SECRET);
  vm.setAdapter("qwen-web");

  assert.equal(vm.validate(), false);
  assert.equal(vm.errorOf("adapter"), "Семейство qwen-web ещё не реализовано.");
});

test("tunables come from the descriptor, never from vendor guesswork", () => {
  const vm = formFor();

  assert.equal(vm.honours("temperature"), true);
  assert.equal(vm.honours("topK"), false);

  vm.setAdapter("qwen-web");
  assert.equal(vm.honours("temperature"), false);
});

test("capabilities the family cannot serve are refused with a reason", () => {
  const vm = formFor();
  vm.setAdapter("qwen-web");

  assert.equal(
    vm.capabilityDisabledReason("embedding"),
    "Семейство qwen-web не отдаёт эмбеддинги.",
  );
  vm.toggleCapability("embedding");
  assert.deepEqual(vm.capabilities, ["text"]);
});

test("switching protocol updates the default URL and clears the API credential", () => {
  const vm = formFor();
  assert.equal(vm.baseUrl, "https://api.openai.com/v1");
  vm.setSecretId(SECRET);
  vm.setAdapter("anthropic");
  assert.equal(vm.baseUrl, "https://api.anthropic.com");
  assert.equal(vm.secretId, null);
  vm.setName("Clauden");
  assert.equal(vm.validate(), false);
  assert.notEqual(vm.errorOf("secretId"), undefined);
  vm.setBaseUrl("https://clauden.best/v1");
  vm.setAdapter("openai-compatible");
  assert.equal(vm.baseUrl, "https://clauden.best/v1");
  vm.setAdapter("qwen-web");
  assert.equal(vm.baseUrl, "https://chat.qwen.ai/api/v2");
});

test("dirty tracking sees connection, name and settings edits", () => {
  const vm = formFor(true);
  assert.equal(vm.dirty, false);

  vm.setSetting("topK", 40);
  assert.equal(vm.dirty, true);
});

test("local providers use the active text or embedding tab without credentials", () => {
  const onText = new ProviderFormVm({
    adapters: ADAPTERS,
    accounts: ACCOUNTS,
    capability: "text",
    provider: null,
  });
  assert.equal(
    onText.adapterOptions.some((entry) => entry.family === "local"),
    true,
  );
  onText.setAdapter("local");
  onText.setName("Локальный чат");
  assert.equal(onText.validate(), true);
  const text = CreateProviderInput.parse(onText.toCreateInput());
  assert.deepEqual(text.capabilities, ["text"]);
  assert.equal(text.baseUrl, "local://models");
  assert.equal(text.secretId, null);
  const image = new ProviderFormVm({
    adapters: ADAPTERS,
    accounts: ACCOUNTS,
    capability: "image",
    provider: null,
  });
  assert.equal(image.adapterOptions.some((entry) => entry.family === "local"), false);

  const vm = new ProviderFormVm({
    adapters: ADAPTERS,
    accounts: ACCOUNTS,
    capability: "embedding",
    provider: null,
  });
  assert.equal(
    vm.adapterOptions.some((entry) => entry.family === "local"),
    true,
  );

  vm.setAdapter("local");
  assert.equal(vm.isLocal, true);
  assert.deepEqual(vm.capabilities, ["embedding"]);
  assert.equal(vm.secretId, null);
  assert.notEqual(vm.capabilityDisabledReason("text"), null);

  assert.equal(vm.validate(), false);
  assert.equal(vm.errorOf("name") !== undefined, true);

  vm.setName("Мои модели");
  assert.equal(vm.validate(), true);

  const input = CreateProviderInput.parse(vm.toCreateInput());
  assert.equal(input.adapter, "local");
  assert.equal(input.baseUrl, "local://models");
  assert.equal(input.secretId, null);
  assert.deepEqual(input.capabilities, ["embedding"]);
});
