import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { createIpcClient } from "@zvs/ipc";
import { AppErrorCode, contract, SkillDetailDto, type Contract } from "@zvs/shared";
import { createFakeBridge } from "../../../../test/helpers/fakeBridge.ts";
import { createEventRouter } from "../../src/renderer/app/EventRouter.ts";
import StoreProvider from "../../src/renderer/app/StoreProvider.tsx";
import SkillsWorkspace from "../../src/renderer/features/skills/SkillsWorkspace.tsx";
import {
  updatedNotice,
  updateLabel,
} from "../../src/renderer/features/skills/skillPresentation.ts";
import { createRootStore } from "../../src/renderer/stores/RootStore.ts";
import ToastProvider from "../../src/renderer/ui/molecules/ToastProvider.tsx";

const update = { version: "1.1.0", modified: false };
const outdated = SkillDetailDto.parse({
  id: "0199aa11-1111-7111-8111-111111111111",
  key: "release-notes",
  name: "Заметки о выпуске",
  description: "Составляет заметки о выпуске",
  enabled: true,
  source: "bundled",
  status: "ready",
  issues: [],
  fileCount: 0,
  version: "1.0.0",
  author: null,
  update,
  createdAt: 1,
  updatedAt: 1,
  instructions: "# Заметки",
  files: [],
});
const current = { ...outdated, version: "1.1.0", update: null };
const notice = updatedNotice(current.name, current.version);

async function show() {
  const bridge = createFakeBridge<Contract>()
    .handle("skills.list", () => [outdated])
    .handle("skills.get", () => outdated)
    .handle("skills.updateBundled", () => current);
  const store = createRootStore({
    ipc: createIpcClient(contract, bridge),
    events: createEventRouter(),
  });
  render(
    <StoreProvider store={store}>
      <ToastProvider>
        <SkillsWorkspace />
      </ToastProvider>
    </StoreProvider>,
  );
  return {
    bridge,
    store,
    button: await screen.findByRole("button", { name: updateLabel(update) }),
  };
}

test("a skill update is announced in a toast", async () => {
  const { button } = await show();
  fireEvent.click(button);
  const toast = await screen.findByRole("status");
  expect(toast.textContent).toBe(`${notice.message}${notice.detail}`);
});

test("a failed skill update shows its error and no toast", async () => {
  const { bridge, store, button } = await show();
  bridge.fail("skills.updateBundled", AppErrorCode.UNKNOWN, "x");
  fireEvent.click(button);
  await waitFor(() => expect(store.skills.error).not.toBeNull());
  expect(screen.queryByText(notice.message)).toBeNull();
});
