import assert from "node:assert/strict";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import { contract, ProjectDto, type Contract } from "@zvs/shared";
import StoreProvider from "../../src/renderer/app/StoreProvider.tsx";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import AnswerFlow from "../../src/renderer/features/chat/AnswerFlow.tsx";
import ProjectSection from "../../src/renderer/features/projects/ProjectSection.tsx";
import ProjectSettingsModal from "../../src/renderer/features/projects/ProjectSettingsModal.tsx";
import {
  FILES_EMPTY,
  FILES_OPEN,
  PROJECT_FILES,
  NAME_LABEL,
  PROJECT_SETTINGS,
  SAVE,
  TAB_FILES,
  TAB_MEMORY,
} from "../../src/renderer/features/projects/projectCopy.ts";
import RunContext from "../../src/renderer/features/chat/RunContext.tsx";
import ChatFolderBlock from "../../src/renderer/features/chat/ChatFolderBlock.tsx";
import {
  CHOOSE_FOLDER,
  FOLDER_UNREACHABLE,
} from "../../src/renderer/features/chat/workingFolderCopy.ts";
import { PROJECT_PLACEHOLDER } from "../../src/renderer/features/memory/memoryCopy.ts";
import { createRootStore } from "../../src/renderer/stores/RootStore.ts";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";

const site = ProjectDto.parse({
  id: "0199bb11-9999-7111-8111-000000000001",
  name: "Сайт",
  description: "",
  instructions: "Писать кратко.",
  folder: "D:\\site",
  folderAccess: "granted",
  attachedStoreIds: [],
  createdAt: 1,
  updatedAt: 1,
});

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
});

afterEach(() => vi.restoreAllMocks());

test("project settings open from the project menu, switch sections and save", async () => {
  const updates: unknown[] = [];
  const bridge = createFakeBridge<Contract>()
    .handle("settings.get", ({ key }) => ({ key }))
    .handle("projects.list", () => [site])
    .handle("projects.files.list", () => [])
    .handle("memory.list", () => [])
    .handle("chat.conversations.list", () => [])
    .handle("projects.update", (input) => {
      updates.push(input);
      return ProjectDto.parse({ ...site, ...input });
    });
  const store = createRootStore({
    ipc: createIpcClient(contract, bridge),
    events: createEventRouter(),
  });
  await store.projects.load();
  render(
    <StoreProvider store={store}>
      <ProjectSection projects={store.projects} chat={store.chat} renderRow={() => null} />
      <ProjectSettingsModal />
    </StoreProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Действия проекта/u }));
  const option = screen.getByText(PROJECT_SETTINGS);
  expect(option.closest(".invisible")).toBeNull();
  fireEvent.click(option);
  const dialog = await screen.findByRole("dialog", { name: PROJECT_SETTINGS });
  const name = within(dialog).getByLabelText(new RegExp(NAME_LABEL, "u"));
  assert(name instanceof HTMLInputElement);
  expect(name.value).toBe("Сайт");
  fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(TAB_FILES, "u") }));
  await within(dialog).findByText(FILES_EMPTY);
  fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(TAB_MEMORY, "u") }));
  await within(dialog).findByPlaceholderText(PROJECT_PLACEHOLDER);
  fireEvent.click(within(dialog).getByRole("radio", { name: /Основное/u }));
  fireEvent.change(within(dialog).getByLabelText(new RegExp(NAME_LABEL, "u")), {
    target: { value: "Портал" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: SAVE }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(updates).toHaveLength(1);
  expect(store.projects.items[0]?.name).toBe("Портал");
});

test("a round with reasoning and text renders both under distinct keys", () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(
    <AnswerFlow
      content="Ответ"
      reasoning="Рассуждение"
      rounds={[{ text: "Ответ", reasoning: "Рассуждение", estimated: false }]}
      toolCalls={[]}
      generating={false}
      renderToolItems={() => null}
      renderText={(text) => <p>{text}</p>}
    />,
  );
  expect(screen.getAllByText("Ответ")).toHaveLength(1);
  expect(errors).not.toHaveBeenCalled();
});

test("project files open from the context panel and a lost folder shows a warning", async () => {
  const opened: unknown[] = [];
  let access: "unreachable" | "granted" = "unreachable";
  const bridge = createFakeBridge<Contract>()
    .handle("settings.get", ({ key }) => ({ key }))
    .handle("projects.list", () => [{ ...site, folderAccess: access }])
    .handle("projects.files.list", () => [{ name: "brief.md", size: 9, modifiedAt: 1 }])
    .handle("chat.conversations.list", () => [])
    .handle("chat.pickFolder", () => ({ path: "D:\\next" }))
    .handle("projects.update", ({ folder }) => {
      access = "granted";
      return ProjectDto.parse({ ...site, folder });
    })
    .handle("documents.open", (input) => {
      opened.push(input);
      throw new Error("no viewer here");
    });
  const store = createRootStore({
    ipc: createIpcClient(contract, bridge),
    events: createEventRouter(),
  });
  await store.projects.load();
  store.chat.newProjectChat(site.id);
  render(
    <StoreProvider store={store}>
      <ProjectSection projects={store.projects} chat={store.chat} renderRow={() => null} />
      <RunContext store={store.chat} />
      <ChatFolderBlock store={store.chat} />
    </StoreProvider>,
  );
  expect(screen.getByRole("img", { name: FOLDER_UNREACHABLE })).toBeDefined();
  const files = await screen.findByRole("list", { name: PROJECT_FILES });
  fireEvent.click(within(files).getByRole("button", { name: `${FILES_OPEN}: brief.md` }));
  await waitFor(() =>
    expect(opened).toEqual([{ source: "projectFile", projectId: site.id, name: "brief.md" }]),
  );
  fireEvent.click(screen.getByRole("button", { name: CHOOSE_FOLDER }));
  await waitFor(() => expect(screen.queryByRole("img", { name: FOLDER_UNREACHABLE })).toBeNull());
  expect(store.chat.folderUnreachable).toBe(false);
});
