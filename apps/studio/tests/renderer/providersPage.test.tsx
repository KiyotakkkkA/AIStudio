import assert from "node:assert/strict";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { test } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import { contract, type Contract, type ProviderCapability } from "@zvs/shared";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import StoreProvider from "../../src/renderer/app/StoreProvider.tsx";
import { createRootStore } from "../../src/renderer/stores/RootStore.ts";
import { TAB_LABELS } from "../../src/renderer/features/providers/providerTabs.ts";
import ProvidersPage from "../../src/renderer/pages/ProvidersPage.tsx";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import {
  ACCOUNTS,
  ADAPTERS,
  EMBEDDER,
  OLLAMA,
  provider,
  SECRETS,
  summary,
} from "./providerFixtures.ts";
import { SEARCH_PLACEHOLDER } from "../../src/renderer/ui/atoms/SelectInput.tsx";
import { PROVIDER_TYPE_LABEL } from "../../src/renderer/features/providers/providerPresentation";
import {
  PROVIDER_CONTROL_ACTIONS_LABEL,
  PROBE_PROVIDER,
} from "../../src/renderer/features/providers/ProviderControlActions";
import {
  PROVIDER_ACTIONS,
  DELETE_PROVIDER,
  DELETE_PROVIDER_TITLE,
  DELETE_PROVIDER_ACCEPT,
} from "../../src/renderer/features/providers/ProviderActionsMenu";

function renderPage(selectedProvider = provider()) {
  const bridge = createFakeBridge<Contract>();
  bridge.handle("settings.get", ({ key }) => ({ key }));
  bridge.handle("providers.adapters", () => ADAPTERS.map((entry) => ({ ...entry })));
  bridge.handle("secrets.list@2", () => SECRETS.map((entry) => ({ ...entry })));
  bridge.handle("accounts.list", () => [...ACCOUNTS]);
  bridge.handle("providers.list", ({ capability }: { capability?: ProviderCapability }) => {
    if (capability === "text") return [summary({ id: OLLAMA })];
    if (capability === "embedding") {
      return [summary({ id: EMBEDDER, name: "Ollama Embeddings", capabilities: ["embedding"] })];
    }
    return [];
  });
  bridge.handle("providers.get", () => selectedProvider);

  render(
    <MemoryRouter>
      <StoreProvider
        store={createRootStore({
          ipc: createIpcClient(contract, bridge),
          events: createEventRouter(),
        })}
      >
        <ProvidersPage />
      </StoreProvider>
    </MemoryRouter>,
  );
  return bridge;
}

test("model checkboxes allow multiple selections and filtering preserves checked models", async () => {
  renderPage();
  const first = await screen.findByRole("checkbox", { name: "Использовать модель: gpt-oss:120b" });
  const second = screen.getByRole("checkbox", { name: "Использовать модель: qwen3-coder:480b" });
  fireEvent.click(first);
  fireEvent.click(second);
  assert.equal((first as HTMLInputElement).checked, true);
  assert.equal((second as HTMLInputElement).checked, true);
  fireEvent.click(screen.getByRole("checkbox", { name: "Бесплатные модели" }));
  assert.equal(
    screen.queryByRole("checkbox", { name: "Использовать модель: qwen3-coder:480b" }),
    null,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Бесплатные модели" }));
  assert.equal(
    (
      screen.getByRole("checkbox", {
        name: "Использовать модель: qwen3-coder:480b",
      }) as HTMLInputElement
    ).checked,
    true,
  );
  assert.equal(screen.queryByRole("checkbox", { name: "Не используют данные для обучения" }), null);
});

test("provider deletion is the only workspace menu action and requires confirmation", async () => {
  const bridge = renderPage();
  bridge.handle("providers.remove", () => undefined);
  await screen.findByText("Настройка подключения");
  assert.equal(screen.queryByRole("button", { name: DELETE_PROVIDER }), null);
  const trigger = screen.getByRole("button", { name: PROVIDER_ACTIONS });
  assert.equal(trigger.closest("header"), null);
  fireEvent.click(trigger);
  assert.equal(screen.getAllByRole("menuitem").length, 1);
  fireEvent.click(screen.getByRole("menuitem", { name: DELETE_PROVIDER }));
  const dialog = await screen.findByRole("dialog", { name: DELETE_PROVIDER_TITLE });
  assert.equal(bridge.calls.filter((call) => call.channel === "providers.remove").length, 0);
  fireEvent.click(within(dialog).getByRole("button", { name: DELETE_PROVIDER_ACCEPT }));
  await waitFor(() => {
    assert.deepEqual(bridge.calls.find((call) => call.channel === "providers.remove")?.payload, {
      id: OLLAMA,
    });
  });
});

test("connection checking belongs to the persistent control actions alongside saving", async () => {
  renderPage();
  const actions = await screen.findByRole("group", { name: PROVIDER_CONTROL_ACTIONS_LABEL });
  assert.ok(within(actions).getByRole("button", { name: PROBE_PROVIDER }));
  assert.equal(screen.getAllByRole("button", { name: PROBE_PROVIDER }).length, 1);
  assert.equal(actions.closest("section"), null);
});

test("the page mounts one form and one list, with the token as a picker over secrets", async () => {
  renderPage();

  assert.ok(await screen.findByText("Настройка подключения"));

  assert.ok(await screen.findByRole("radio", { name: `${TAB_LABELS.text} 1`, checked: true }));

  // The credential never appears as a typed field: no password input anywhere on the page.
  assert.equal(document.querySelectorAll('input[type="password"]').length, 0);
  const tokenField = screen.getByText("API-токен").parentElement;
  assert.ok(tokenField !== null);
  assert.equal(
    tokenField.querySelectorAll(`input:not([placeholder="${SEARCH_PLACEHOLDER}"])`).length,
    0,
    "the token is picked, never typed",
  );
  assert.equal(screen.queryByRole("radiogroup", { name: "Способ авторизации" }), null);

  const models = screen.getAllByText("gpt-oss:120b");
  assert.ok(models.length > 0);
});

test("web adapter hides the vendor field", async () => {
  renderPage(
    provider({
      adapter: "qwen-web",
      authMode: "account",
      secretId: null,
      accountId: null,
    }),
  );

  assert.ok(await screen.findByText(PROVIDER_TYPE_LABEL));
  assert.equal(screen.queryByText("Вендор"), null);
  assert.equal(screen.queryByText("Способ авторизации"), null);
});
