import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import {
  AppErrorCode,
  contract,
  ConversationDetailDto,
  RunHandleDto,
  type Contract,
} from "@zvs/shared";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import StoreProvider from "../../src/renderer/app/StoreProvider.tsx";
import ArchivedConversations from "../../src/renderer/features/chat/archive/ArchivedConversations.tsx";
import {
  ARCHIVE_EMPTY,
  ARCHIVE_LOAD_ERROR,
  ARCHIVE_REMOVE,
  ARCHIVE_REMOVE_ERROR,
  ARCHIVE_RESTORE,
} from "../../src/renderer/features/chat/archive/archiveCopy.ts";
import { REMOVE_CONVERSATION_TITLE } from "../../src/renderer/features/chat/conversationListCopy.ts";
import { createRootStore } from "../../src/renderer/stores/RootStore.ts";
import { provider } from "./providerFixtures.ts";

const saved = provider();
const dialog = (suffix: string, title: string, archived: boolean) =>
  ConversationDetailDto.parse({
    id: `0199cc11-5555-7111-8111-00000000000${suffix}`,
    title,
    providerId: saved.id,
    modelId: saved.models[0]!.externalId,
    archived,
    createdAt: 1,
    updatedAt: 1,
    messages: [],
  });

function setup() {
  let dialogs = [dialog("1", "Текущий", false), dialog("2", "Прошлый", true)];
  const bridge = createFakeBridge<Contract>()
    .handle("settings.get", ({ key }) => ({ key }))
    .handle("projects.list", () => [])
    .handle("providers.list", () => [saved])
    .handle("providers.get", () => saved)
    .handle("vectorStores.list", () => [])
    .handle("chat.conversations.list", () => dialogs)
    .handle("chat.conversations.get", ({ id }) => dialogs.find((item) => item.id === id)!)
    .handle("chat.conversations.archive", ({ id, archived }) => {
      dialogs = dialogs.map((item) => (item.id === id ? { ...item, archived } : item));
      return dialogs.find((item) => item.id === id)!;
    })
    .handle("chat.conversations.remove", ({ id }) => {
      dialogs = dialogs.filter((item) => item.id !== id);
    });
  const store = createRootStore({
    ipc: createIpcClient(contract, bridge),
    events: createEventRouter(),
  });
  return { bridge, store, current: dialogs[0]!, past: dialogs[1]! };
}

const titles = (store: ReturnType<typeof setup>["store"]) =>
  store.chat.visibleConversations.map((item) => item.title);

function show(store: ReturnType<typeof setup>["store"]) {
  render(
    <StoreProvider store={store}>
      <ArchivedConversations onBack={() => undefined} />
    </StoreProvider>,
  );
}

test("archiving hides a dialog from the list and leaves it when it is open", async () => {
  const { store, current } = setup();
  await store.chat.mount();
  await store.chat.select(current.id);
  expect(titles(store)).toEqual(["Текущий"]);
  expect(await store.chat.archiveConversation(current.id, true)).toBe(true);
  expect(titles(store)).toEqual([]);
  expect(store.chat.active).toBeNull();
  expect(await store.chat.archiveConversation(current.id, false)).toBe(true);
  expect(titles(store)).toEqual(["Текущий"]);
});

test("a refused archive keeps the dialog and reports the reason", async () => {
  const { bridge, store, current } = setup();
  await store.chat.mount();
  bridge.fail("chat.conversations.archive", AppErrorCode.CONFLICT, "Занято");
  expect(await store.chat.archiveConversation(current.id, true)).toBe(false);
  expect(titles(store)).toEqual(["Текущий"]);
  expect(store.chat.error).toBe("Занято");
});

test("a message sent to an archived dialog returns it to the list", async () => {
  const { bridge, store, past } = setup();
  bridge.handle("chat.send", () =>
    RunHandleDto.parse({
      id: "0199cc11-7777-7111-8111-000000000001",
      streamId: "0199cc11-8888-7111-8111-000000000001",
    }),
  );
  await store.chat.mount();
  await store.chat.select(past.id);
  store.chat.composer.setText("Продолжение");
  await store.chat.send();
  expect(titles(store)).toContain("Прошлый");
  store.chat.dispose();
});

test("the settings page restores a dialog to the chat list", async () => {
  const { store } = setup();
  await store.chat.mount();
  show(store);
  await screen.findByText("Прошлый");
  expect(screen.queryByText("Текущий")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: ARCHIVE_RESTORE }));
  await screen.findByText(ARCHIVE_EMPTY);
  expect(titles(store)).toContain("Прошлый");
});

test("the settings page deletes a dialog after confirmation", async () => {
  const { bridge, store, past } = setup();
  await store.chat.mount();
  show(store);
  await screen.findByText("Прошлый");
  fireEvent.click(screen.getByRole("button", { name: ARCHIVE_REMOVE }));
  const removals = () =>
    bridge.calls.filter((call) => call.channel === "chat.conversations.remove");
  expect(removals()).toHaveLength(0);
  const confirm = await screen.findByRole("dialog", { name: REMOVE_CONVERSATION_TITLE });
  fireEvent.click(within(confirm).getByRole("button", { name: ARCHIVE_REMOVE }));
  await screen.findByText(ARCHIVE_EMPTY);
  expect(removals().map((call) => call.payload)).toEqual([{ id: past.id }]);
  expect(store.chat.conversations.map((item) => item.title)).toEqual(["Текущий"]);
});

test("failures stay on the page and keep the dialog", async () => {
  const { bridge, store, past } = setup();
  await store.archive.load();
  bridge.fail("chat.conversations.remove", AppErrorCode.CONFLICT, "x");
  expect(await store.archive.remove(past.id)).toBe(false);
  expect(store.archive.items).toHaveLength(1);
  expect(store.archive.error).toBe(ARCHIVE_REMOVE_ERROR);
  bridge.fail("chat.conversations.list", AppErrorCode.UNKNOWN, "x");
  await store.archive.load();
  await waitFor(() => expect(store.archive.error).toBe(ARCHIVE_LOAD_ERROR));
});
