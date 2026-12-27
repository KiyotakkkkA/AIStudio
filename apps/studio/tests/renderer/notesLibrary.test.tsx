import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import {
  AppErrorCode,
  contract,
  ConversationDto,
  NoteShelfDto,
  ProjectDto,
  type Contract,
} from "@zvs/shared";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import StoreProvider from "../../src/renderer/app/StoreProvider.tsx";
import NotesLibrary from "../../src/renderer/features/chat/notes/NotesLibrary.tsx";
import {
  NOTE_DELETE,
  NOTE_DELETE_TITLE,
  NOTE_VIEW_LABEL,
  NOTES_DIALOGS_EMPTY,
  NOTES_LOAD_ERROR,
  NOTES_PROJECTS_TAB,
  NOTES_ROW,
} from "../../src/renderer/features/chat/notes/notesCopy.ts";
import { createRootStore } from "../../src/renderer/stores/RootStore.ts";
import { provider } from "./providerFixtures.ts";

const saved = provider();
const dialog = ConversationDto.parse({
  id: "0199cc11-5555-7111-8111-000000000001",
  title: "Сборка",
  providerId: saved.id,
  modelId: saved.models[0]!.externalId,
  createdAt: 1,
  updatedAt: 1,
});
const site = ProjectDto.parse({
  id: "0199cc11-9999-7111-8111-000000000001",
  name: "Сайт",
  description: "",
  instructions: "",
  folder: null,
  folderAccess: null,
  attachedStoreIds: [],
  createdAt: 1,
  updatedAt: 1,
});

function summary(root: string, title: string) {
  return {
    name: "topic.md",
    path: `${root}:notes/topic.md`,
    size: 10,
    modifiedAt: 1,
    id: "0199cc11-4444-7111-8111-000000000001",
    title,
    updatedAt: "2026-11-14T12:00:00Z",
    error: null,
  };
}

function setup() {
  let shelves = [
    NoteShelfDto.parse({ projectId: site.id, notes: [summary("project", "Публикация")] }),
    NoteShelfDto.parse({ conversationId: dialog.id, notes: [summary("chat", "Порядок сборки")] }),
    NoteShelfDto.parse({
      conversationId: "0199cc11-5555-7111-8111-000000000009",
      notes: [summary("chat", "Без диалога")],
    }),
  ];
  const removed: unknown[] = [];
  const bridge = createFakeBridge<Contract>()
    .handle("settings.get", ({ key }) => ({ key }))
    .handle("notes.listAll", () => shelves)
    .handle("notes.list", () => [])
    .handle("chat.conversations.list", () => [dialog])
    .handle("projects.list", () => [site])
    .handle("notes.read", ({ projectId }) => {
      const { title, ...rest } = summary(
        projectId === undefined ? "chat" : "project",
        "Публикация",
      );
      return {
        name: rest.name,
        path: rest.path,
        hash: "a".repeat(64),
        content: "text",
        modifiedAt: 1,
        meta: {
          id: rest.id as never,
          title,
          createdAt: rest.updatedAt,
          updatedAt: rest.updatedAt,
          context: "c",
          readWhen: "r",
          updateWhen: "u",
          deleteWhen: "d",
        },
        body: "Текст заметки проекта",
        error: null,
      };
    })
    .handle("notes.remove", (input) => {
      removed.push(input);
      shelves = shelves.filter((shelf) => shelf.conversationId !== input.conversationId);
    });
  const store = createRootStore({
    ipc: createIpcClient(contract, bridge),
    events: createEventRouter(),
  });
  return { bridge, store, removed };
}

function show(store: ReturnType<typeof setup>["store"]) {
  render(
    <StoreProvider store={store}>
      <NotesLibrary onBack={() => undefined} />
    </StoreProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
});

afterEach(() => vi.restoreAllMocks());

test("notes are grouped by dialog and project, and open in the reader", async () => {
  const { store } = setup();
  show(store);
  expect(
    within(await screen.findByRole("region", { name: dialog.title })).getByText("Порядок сборки"),
  );
  expect(screen.queryByText("Без диалога")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: new RegExp(NOTES_PROJECTS_TAB, "u") }));
  fireEvent.click(await screen.findByText("Публикация"));
  await screen.findByText("Текст заметки проекта");
  const page = screen.getByRole("region", { name: NOTE_VIEW_LABEL });
  expect(within(page).getByText(site.name)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Назад" }));
  expect(screen.getByRole("region", { name: NOTES_ROW.label })).toBeTruthy();
});

test("a note is deleted from the list after confirmation, for its own dialog", async () => {
  const { store, removed } = setup();
  show(store);
  await screen.findByText("Порядок сборки");
  fireEvent.click(screen.getByRole("button", { name: NOTE_DELETE }));
  expect(removed).toEqual([]);
  const confirm = await screen.findByRole("dialog", { name: NOTE_DELETE_TITLE });
  fireEvent.click(within(confirm).getByRole("button", { name: NOTE_DELETE }));
  await waitFor(() => expect(removed).toEqual([{ conversationId: dialog.id, name: "topic.md" }]));
  await screen.findByText(NOTES_DIALOGS_EMPTY);
});

test("a failed load is reported", async () => {
  const { bridge, store } = setup();
  bridge.fail("notes.listAll", AppErrorCode.UNKNOWN, "x");
  await store.notesLibrary.load();
  expect(store.notesLibrary.error).toBe(NOTES_LOAD_ERROR);
  expect(store.notesLibrary.loaded).toBe(false);
});
