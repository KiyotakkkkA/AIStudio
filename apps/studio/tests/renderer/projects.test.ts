import { describe, expect, test, vi } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import {
  AppErrorCode,
  contract,
  ConversationDetailDto,
  ConversationDto,
  ProjectDto,
  type Contract,
} from "@zvs/shared";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import ChatStore from "../../src/renderer/features/chat/ChatStore.ts";
import ProjectStore from "../../src/renderer/features/projects/ProjectStore.ts";
import { SAVE_ERROR } from "../../src/renderer/features/projects/projectCopy.ts";
import { provider } from "./providerFixtures.ts";

const saved = provider();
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
const dialog = ConversationDto.parse({
  id: "0199bb11-5555-7111-8111-000000000001",
  title: "Диалог",
  providerId: saved.id,
  modelId: saved.models[0]!.externalId,
  createdAt: 1,
  updatedAt: 1,
});

function setup() {
  let projects = [site];
  let dialogs = [dialog];
  const bridge = createFakeBridge<Contract>()
    .handle("projects.list", () => projects)
    .handle("projects.create", (input) => {
      const created = ProjectDto.parse({
        ...site,
        ...input,
        id: "0199bb11-9999-7111-8111-000000000002",
        folder: input.folder ?? null,
        folderAccess: input.folder === undefined ? null : "granted",
      });
      projects = [created, ...projects];
      return created;
    })
    .handle("projects.update", (input) => {
      const folder = input.folder === undefined ? site.folder : input.folder;
      const updated = ProjectDto.parse({
        ...site,
        ...input,
        folder,
        folderAccess: folder === null ? null : "granted",
      });
      projects = [updated];
      return updated;
    })
    .handle("projects.remove", ({ id }) => {
      projects = projects.filter((project) => project.id !== id);
      dialogs = [dialog];
    })
    .handle("projects.move", ({ projectId }) => {
      const moved = ConversationDto.parse({
        ...dialog,
        ...(projectId === null ? {} : { projectId }),
      });
      dialogs = [moved];
      return moved;
    })
    .handle("projects.files.list", () => [])
    .handle("projects.files.add", () => [{ name: "brief.md", size: 9, modifiedAt: 1 }])
    .handle("chat.pickFolder", () => ({ path: "D:\\other" }))
    .handle("chat.conversations.list", () => dialogs)
    .handle("chat.conversations.get", () =>
      ConversationDetailDto.parse({ ...dialogs[0], messages: [] }),
    )
    .handle("chat.conversations.create", (input) =>
      ConversationDto.parse({
        ...dialog,
        id: "0199bb11-5555-7111-8111-000000000002",
        projectId: input.projectId,
      }),
    )
    .handle("chat.context", () => {
      throw new Error("no context");
    })
    .handle("providers.list", () => [saved])
    .handle("providers.get", () => saved)
    .handle("vectorStores.list", () => []);
  const ipc = createIpcClient(contract, bridge);
  const chat = new ChatStore(ipc, createEventRouter({ logger: { log: vi.fn() } }));
  const store = new ProjectStore(ipc, {
    onRemoved: () => void chat.reloadConversations(),
    onFolderChanged: () => void chat.reloadConversations(),
  });
  chat.useProjects(() => store.items);
  return { bridge, chat, store };
}

describe("ProjectStore", () => {
  test("a new project needs a name and joins the list", async () => {
    const { bridge, store } = setup();
    await store.load();
    store.openNew();
    expect(store.canSave).toBe(false);
    store.change({ name: "  Отчёт " });
    await store.save();
    expect(bridge.calls.at(-1)?.payload).toEqual({
      name: "Отчёт",
      description: "",
      instructions: "",
      attachedStoreIds: [],
    });
    expect(store.items.map((project) => project.name)).toEqual(["Отчёт", "Сайт"]);
    expect(store.target).toBeNull();
  });

  test("settings save only after a change and can drop the folder", async () => {
    const { bridge, store } = setup();
    await store.load();
    store.openSettings(site.id);
    expect(store.canSave).toBe(false);
    await store.pickFolder();
    expect(store.draft.folder).toBe("D:\\other");
    store.change({ folder: null, folderChanged: true });
    await store.save();
    expect(bridge.calls.find((call) => call.channel === "projects.update")?.payload).toMatchObject({
      id: site.id,
      folder: null,
    });
    expect(store.find(site.id)?.folder).toBeNull();
  });

  test("an edit without a new folder leaves the folder out of the request", async () => {
    const { bridge, store } = setup();
    await store.load();
    store.openSettings(site.id);
    store.change({ name: "Портал" });
    await store.save();
    expect(bridge.calls.at(-1)?.payload).not.toHaveProperty("folder");
  });

  test("an unreachable project folder blocks a draft until it is reconnected", async () => {
    const { bridge, chat, store } = setup();
    bridge.handle("projects.list", () => [{ ...site, folderAccess: "unreachable" }]);
    await store.load();
    await chat.mount();
    chat.newProjectChat(site.id);
    chat.composer.setText("Привет");
    expect(chat.folderUnreachable).toBe(true);
    expect(chat.canSend).toBe(false);
    expect(chat.folderProject?.id).toBe(site.id);
    await store.reconnect(site.id);
    expect(bridge.calls.find((call) => call.channel === "projects.update")?.payload).toEqual({
      id: site.id,
      folder: "D:\\other",
    });
    expect(chat.folderUnreachable).toBe(false);
    expect(chat.canSend).toBe(true);
    chat.dispose();
  });

  test("attached files follow the changes made in the project settings", async () => {
    const { store } = setup();
    await store.load();
    expect(store.filesOf(site.id)).toEqual([]);
    store.openSettings(site.id);
    await store.addFiles();
    expect(store.filesOf(site.id).map((file) => file.name)).toEqual(["brief.md"]);
    store.close();
    expect(store.filesOf(site.id)).toHaveLength(1);
  });

  test("a refused save keeps the draft", async () => {
    const { bridge, store } = setup();
    await store.load();
    store.openSettings(site.id);
    store.change({ name: "Портал" });
    bridge.fail("projects.update", AppErrorCode.UNKNOWN, "x");
    expect(await store.save()).toBeNull();
    expect(store.formError).toBe(SAVE_ERROR);
    expect(store.draft.name).toBe("Портал");
    expect(store.target).toBe(site.id);
  });

  test("added files replace the list", async () => {
    const { store } = setup();
    await store.load();
    store.openSettings(site.id);
    await store.addFiles();
    expect(store.files.map((file) => file.name)).toEqual(["brief.md"]);
  });
});

describe("dialogs in projects", () => {
  test("a draft in a project is previewed and created with the project", async () => {
    const { bridge, chat, store } = setup();
    await Promise.all([store.load(), chat.mount()]);
    chat.newProjectChat(site.id);
    expect(chat.project?.name).toBe("Сайт");
    await vi.waitFor(() =>
      expect(
        bridge.calls.findLast((call) => call.channel === "chat.context")?.payload,
      ).toMatchObject({ projectId: site.id }),
    );
    bridge.fail("chat.bindFolder", AppErrorCode.UNKNOWN, "x");
    await chat.pickFolder();
    expect(
      bridge.calls.find((call) => call.channel === "chat.conversations.create")?.payload,
    ).toMatchObject({ projectId: site.id });
    expect(chat.active?.projectId).toBe(site.id);
    chat.newChat();
    expect(chat.projectId).toBeNull();
    chat.unmount();
  });

  test("moving updates the open dialog and leaving clears the project", async () => {
    const { chat, store } = setup();
    await Promise.all([store.load(), chat.mount()]);
    await chat.select(dialog.id);
    await chat.moveToProject(dialog.id, site.id);
    expect(chat.projectId).toBe(site.id);
    await chat.moveToProject(dialog.id, null);
    expect(chat.projectId).toBeNull();
    expect(chat.conversations[0]?.projectId).toBeUndefined();
    chat.unmount();
  });

  test("removing a project keeps its dialogs without the project", async () => {
    const { chat, store } = setup();
    await Promise.all([store.load(), chat.mount()]);
    await chat.select(dialog.id);
    await chat.moveToProject(dialog.id, site.id);
    expect(await store.remove(site.id)).toBe(true);
    await vi.waitFor(() => expect(chat.projectId).toBeNull());
    expect(chat.conversations).toHaveLength(1);
    chat.unmount();
  });
});
