import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ChatToolCallDto, type Json } from "@zvs/shared";
import ChatToolCalls from "../../src/renderer/features/chat/ChatToolCalls";
import {
  AUTHORISATION_TITLE,
  TOOL_PRESENTATION,
  authorisationView,
  isBuiltinTool,
  lineRange,
  toolPresentation,
  toolTitle,
} from "../../src/renderer/features/chat/toolCallCopy.ts";
import { resultLines, toolCallView } from "../../src/renderer/features/chat/toolCallView.ts";
import { toolCallSummary } from "../../src/renderer/features/chat/toolCallSummary.ts";
import { EXEC_MODE_COPY } from "../../src/renderer/features/execPolicy/execPolicyCopy.ts";

const call = (key: string, args: Json, extra: Partial<ChatToolCallDto> = {}) =>
  ChatToolCallDto.parse({
    id: `call_${key}`,
    key,
    name: key.replaceAll(".", "_"),
    round: 0,
    arguments: args,
    status: "succeeded",
    ...extra,
  });

function expectVisibleArguments(args: Json): void {
  const text = JSON.stringify(args, null, 2);
  const block = screen.getByText(
    (_, element) => element?.tagName === "PRE" && element.textContent === text,
  );
  expect(block.closest('[aria-hidden="true"]')).toBeNull();
}

const citation = {
  storeId: "0199bb11-7777-7111-8111-000000000001",
  documentId: "doc-1",
  sourcePath: "C:/docs/policy/vacation.pdf",
  chunkIndex: 2,
  score: 0.82,
  section: "Отпуск",
  page: 4,
};

test("every built-in tool has a Russian title and unknown tools keep their key", () => {
  for (const [key, presentation] of Object.entries(TOOL_PRESENTATION)) {
    expect(presentation.title).not.toBe(key);
    expect(isBuiltinTool(key)).toBe(true);
  }
  expect(toolTitle("fs.read")).toBe(TOOL_PRESENTATION["fs.read"]!.title);
  expect(isBuiltinTool("mcp.docs.search")).toBe(false);
  expect(toolPresentation("mcp.docs.search")).toMatchObject({
    title: "mcp.docs.search",
    category: "other",
  });
});

test("search calls carry the query, the store filter and the cited fragments", () => {
  const view = toolCallView(
    call(
      "knowledge.search",
      { query: "отпуск", store: "Кадры", limit: 4 },
      { meta: { query: "отпуск", citations: [citation] } },
    ),
  );
  expect(view).toMatchObject({ kind: "search", query: "отпуск", store: "Кадры", limit: 4 });
  expect(view?.kind === "search" ? view.citations?.map((item) => item.documentId) : null).toEqual([
    "doc-1",
  ]);

  const vector = toolCallView(
    call("vector.search", { query: "q", storeId: citation.storeId, k: 3 }),
  );
  expect(vector).toMatchObject({ kind: "search", store: null, limit: 3, citations: null });
});

test("a document read names the cited source instead of the raw id", () => {
  expect(
    toolCallView(
      call(
        "knowledge.read",
        { documentId: "doc-1", fromChunk: 0, toChunk: 3 },
        { meta: { citations: [citation] } },
      ),
    ),
  ).toEqual({ kind: "document", document: citation.sourcePath, section: null, from: 0, to: 3 });
  expect(toolCallView(call("knowledge.read", { documentId: "doc-9" }))).toMatchObject({
    document: "doc-9",
  });
});

test("file tools turn their arguments into folders, files and search flags", () => {
  expect(
    toolCallView(call("fs.list", { recursive: true, glob: "**/*.ts", conversationId: "c" })),
  ).toEqual({ kind: "folder", path: null, recursive: true, glob: "**/*.ts", limit: null });
  expect(
    toolCallView(
      call("fs.read", {
        paths: [{ path: "src/a.ts", startLine: 10, endLine: 40 }, { path: "README.md" }, { x: 1 }],
      }),
    ),
  ).toEqual({
    kind: "files",
    files: [
      { path: "src/a.ts", start: 10, end: 40 },
      { path: "README.md", start: null, end: null },
    ],
  });
  expect(
    toolCallView(call("fs.search", { query: "TODO\\b", regex: true, ignoreCase: true })),
  ).toMatchObject({ kind: "grep", regex: true, ignoreCase: true, path: null });
  expect(toolCallView(call("fs.read", { paths: [] }))).toBeNull();
});

test("process, skill and job calls get their own views and unknown calls fall back", () => {
  expect(toolCallView(call("shell.run", { argv: ["npm", "test"], cwd: "app" }))).toEqual({
    kind: "command",
    argv: ["npm", "test"],
    cwd: "app",
    reason: null,
  });
  expect(
    toolCallView(call("shell.run", { argv: ["npm", "test"], reason: "Проверить тесты" })),
  ).toMatchObject({ kind: "command", reason: "Проверить тесты" });
  expect(
    toolCallSummary(call("shell.run", { argv: ["npm", "test"], reason: "Проверить тесты" }))
      .activity,
  ).toBe("Проверить тесты");
  expect(
    toolCallView(call("skill.script", { key: "docx", path: "scripts/a.py", args: ["-v"] })),
  ).toMatchObject({ kind: "skill", skill: "docx", path: "scripts/a.py", args: ["-v"] });
  expect(toolCallView(call("job.run", { job: "reindex", params: { a: 1 } }))).toEqual({
    kind: "fields",
    fields: [{ label: "job", value: "reindex" }],
  });
  expect(toolCallView(call("knowledge.list", {}))).toBeNull();
  expect(toolCallView(call("mcp.docs.search", { query: "x" }))).toBeNull();
  expect(toolCallView(call("fs.list", "not an object"))).toBeNull();
});

test("line ranges and result sizes read naturally", () => {
  expect(lineRange(null, null)).toBe("целиком");
  expect(lineRange(5, null)).toBe("строки 5–конец");
  expect(lineRange(null, 9)).toBe("строки 1–9");
  expect(resultLines("")).toBe(0);
  expect(resultLines("a\nb\nc")).toBe(3);
});

test("a card shows the tool key and opens its arguments for an approval", () => {
  const pending = call(
    "fs.read",
    { paths: [{ path: "src/a.ts" }] },
    { status: "awaiting-approval", approvalId: "0199bb11-5555-7111-8111-000000000009" },
  );
  render(
    <ChatToolCalls
      calls={[pending]}
      approvalFor={(id) => (id === null ? undefined : { id, busy: false })}
    />,
  );
  const header = screen.getByRole("button", { name: /fs\.read/ });
  expect(header.getAttribute("aria-expanded")).toBe("true");
  expect(header.textContent).toContain(JSON.stringify(pending.arguments));
  expectVisibleArguments(pending.arguments);
  expect(screen.getByText("src/a.ts")).toBeDefined();
  fireEvent.click(header);
  expect(header.getAttribute("aria-expanded")).toBe("false");
});

test("a collapsed built-in call shows one title even for older records", () => {
  const title = toolTitle("fs.list");
  const args = { path: "src", glob: "*.ts" };
  const legacy = ChatToolCallDto.parse({ ...call("fs.list", args), purpose: title });
  expect(toolCallSummary(legacy)).toEqual({ title, activity: null, argumentsPreview: null });

  render(<ChatToolCalls calls={[legacy]} approvalFor={() => undefined} />);
  const header = screen.getByRole("button", { name: new RegExp(title) });
  expect(header.textContent?.split(title)).toHaveLength(2);
  expect(header.textContent).not.toContain(JSON.stringify(args));
  fireEvent.click(header);
  expect(header.textContent).toContain("fs.list");
  expect(header.textContent).toContain(JSON.stringify(args));
  expectVisibleArguments(args);
});

test("plugin calls show their registered title and expand to the key and arguments", () => {
  const args = { subject: "Test" };
  const title = "Отправка письма · Почта";
  const mail = call("mail.account.send", args, { title, status: "failed" });
  expect(toolCallSummary(mail)).toEqual({ title, activity: null, argumentsPreview: null });
  expect(toolCallSummary(call("mcp.demo.fetch", {})).title).toBe("mcp.demo.fetch");

  render(<ChatToolCalls calls={[mail]} approvalFor={() => undefined} />);
  const header = screen.getByRole("button", { name: new RegExp(title) });
  expect(header.textContent).not.toContain(JSON.stringify(args));
  fireEvent.click(header);
  expect(header.textContent).toContain(mail.key);
  expect(header.textContent).toContain(JSON.stringify(args));
  expectVisibleArguments(args);
});

test("an authorisation names the mode, or keeps the judge source and its reason", () => {
  const policy = authorisationView({ kind: "policy", source: "safety-ask" });
  expect(policy.label).toContain(EXEC_MODE_COPY["safety-ask"].label);
  expect(policy.source).toBeNull();
  expect(policy.reason).toBeNull();
  const judged = authorisationView({
    kind: "judge",
    source: "gpt-oss:120b",
    reason: "Удаляется временный файл.",
  });
  expect(judged.source).toBe("gpt-oss:120b");
  expect(judged.reason).toBe("Удаляется временный файл.");
  expect(authorisationView({ kind: "approved" }).source).toBeNull();
});

test("the expanded call shows why it ran", () => {
  render(
    <ChatToolCalls
      calls={[
        call(
          "fs.apply",
          { changes: [] },
          {
            status: "succeeded",
            authorisation: { kind: "judge", source: "judge-model", reason: "Причина решения." },
          },
        ),
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { expanded: false }));
  expect(screen.getByText(AUTHORISATION_TITLE)).toBeTruthy();
  expect(screen.getByText("Причина решения.")).toBeTruthy();
  expect(screen.getByText("judge-model")).toBeTruthy();
});
