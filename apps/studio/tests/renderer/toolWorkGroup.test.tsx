import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { type ChatRoundDto, ChatToolCallDto } from "@zvs/shared";
import { StoreContext } from "../../src/renderer/stores/StoreContext";
import type { RootStore } from "../../src/renderer/stores/RootStore";
import { PIPELINE_LABEL } from "../../src/renderer/features/chat/Pipeline";
import { durationLabel } from "../../src/renderer/features/chat/processCopy";
import ChatMessage from "../../src/renderer/features/chat/ChatMessage";
import { ToolCallItems } from "../../src/renderer/features/chat/ChatToolCalls";
import { TOOL_CALLS_LABEL } from "../../src/renderer/features/chat/toolCallCopy";
import {
  WORKED_LEAD,
  workedDuration,
  workGroupLabel,
} from "../../src/renderer/features/chat/ToolWorkGroup";

const rootStore = {
  chat: { attachSelection: vi.fn(), openSite: vi.fn() },
  viewer: { openCitation: vi.fn(), openSelection: vi.fn() },
} as unknown as RootStore;

const call = (extra: Partial<ChatToolCallDto> = {}) =>
  ChatToolCallDto.parse({
    id: "call_1",
    key: "fs.read",
    name: "fs_read",
    round: 0,
    arguments: { paths: ["a.md"] },
    status: "succeeded",
    durationMs: 200_000,
    ...extra,
  });

function renderMessage(props: {
  readonly generating?: boolean;
  readonly rounds?: ChatRoundDto[];
  readonly toolCalls?: ChatToolCallDto[];
  readonly completedAt?: number;
}) {
  return render(
    <StoreContext.Provider value={rootStore}>
      <ChatMessage
        content="Готово."
        stores={[]}
        toolCalls={props.toolCalls ?? [call()]}
        rounds={props.rounds}
        reasoning={props.rounds?.map((round) => round.reasoning).join("")}
        completedAt={props.completedAt}
        renderToolItems={(calls) => <ToolCallItems calls={calls} />}
        generating={props.generating ?? false}
      />
    </StoreContext.Provider>,
  );
}

test("worked duration formats milliseconds, seconds and minutes", () => {
  expect(workedDuration(500)).toBe("500 мс");
  expect(workedDuration(45_000)).toBe("45 с");
  expect(workedDuration(60_000)).toBe("1 мин");
  expect(workedDuration(200_000)).toBe("3 мин 20 с");
  expect(workGroupLabel(200_000, 3)).toBe(`${WORKED_LEAD} 3 мин 20 с`);
  expect(workGroupLabel(0, 1)).toBe("Вызовы инструментов · 1 вызов");
  expect(workGroupLabel(0, 3)).toBe("Вызовы инструментов · 3 вызова");
});

test("a finished answer folds its tool calls into a collapsed work group", () => {
  renderMessage({});
  const toggle = screen.getByRole("button", { name: workGroupLabel(200_000, 1) });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("list", { name: TOOL_CALLS_LABEL })).toBeNull();

  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("list", { name: TOOL_CALLS_LABEL })).toBeTruthy();
});

test("each group includes its own reasoning and calls up to the next visible text", () => {
  renderMessage({
    rounds: [
      { text: "", reasoning: "A", reasoningMs: 1500, estimated: false },
      { text: "", reasoning: "", estimated: false },
      { text: "Готово", reasoning: "B", reasoningMs: 2500, estimated: false },
      { text: ".", reasoning: "C", reasoningMs: 300, estimated: false },
    ],
    toolCalls: [
      call(),
      call({ id: "call_2", round: 1, durationMs: 50_000 }),
      call({ id: "call_3", round: 2, durationMs: 500 }),
    ],
  });
  fireEvent.click(screen.getByRole("button", { name: workGroupLabel(254_000, 2) }));
  const first = within(screen.getByRole("list", { name: PIPELINE_LABEL }));
  expect(first.getByText(durationLabel(1500))).toBeTruthy();
  expect(first.getByText(durationLabel(2500))).toBeTruthy();
  expect(first.queryByText(durationLabel(300))).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: workGroupLabel(254_000, 2) }));
  fireEvent.click(screen.getByRole("button", { name: workGroupLabel(800, 1) }));
  const second = within(screen.getByRole("list", { name: PIPELINE_LABEL }));
  expect(second.getByText(durationLabel(300))).toBeTruthy();
});

test("a group without tool timing shows its call count", () => {
  renderMessage({ toolCalls: [call({ durationMs: 0 })] });
  expect(screen.getByRole("button", { name: workGroupLabel(0, 1) })).toBeTruthy();
});

test("a completed answer shows its completion timestamp beside the actions", () => {
  const completedAt = new Date(2026, 10, 5, 23, 50).getTime();
  const { container } = renderMessage({ completedAt });
  const timestamp = container.querySelector("time");
  expect(timestamp?.getAttribute("datetime")).toBe(new Date(completedAt).toISOString());
  expect(timestamp?.textContent).toBe("четверг 23:50");
  expect(
    timestamp?.parentElement?.querySelector('button[aria-label="Копировать сообщение"]'),
  ).toBeTruthy();
});

test("an in-progress answer does not show a completion timestamp", () => {
  const { container } = renderMessage({ generating: true, completedAt: 1_000 });
  expect(container.querySelector("time")).toBeNull();
});

test("a streaming answer keeps the timeline expanded", () => {
  renderMessage({ generating: true });
  expect(screen.queryByRole("button", { name: new RegExp(WORKED_LEAD, "u") })).toBeNull();
  expect(screen.getByRole("list", { name: TOOL_CALLS_LABEL })).toBeTruthy();
});
