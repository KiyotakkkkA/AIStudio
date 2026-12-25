import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import ChatMarkdown from "../../src/renderer/features/chat/ChatMarkdown";
import {
  evaluate,
  parseFormula,
  type Value,
} from "../../src/renderer/features/chat/widgets/formula";
import {
  exprText,
  formatAnswers,
  isReplyTo,
  resolve as resolveValues,
  unanswered,
} from "../../src/renderer/features/chat/widgets/scope";
import { MAX_SPEC_LENGTH, readWidget } from "../../src/renderer/features/chat/widgets/spec";
import { splitCounts } from "../../src/renderer/features/chat/widgets/splitCounts";
import {
  ANSWERS_SENT,
  CHECK_ANSWER,
  QUIZ_CORRECT,
  QUIZ_WRONG,
  REQUEST_FIX,
  RESET_PANEL,
  SEND_ANSWERS,
  WIDGET_FAILED,
  fixRequest,
  remainingAnswers,
} from "../../src/renderer/features/chat/widgets/widgetCopy";
import { OTHER_OPTION, RECOMMENDED } from "../../src/renderer/features/chat/questionCopy";

const skill = resolve(import.meta.dirname, "../../../../crates/zvs-host/skills/chat-ui");
const fenced = (spec: unknown) =>
  "```zvs-ui\n" + (typeof spec === "string" ? spec : JSON.stringify(spec)) + "\n```";
const parseWidget = (code: string) => readWidget(code).spec ?? null;
const read = (spec: unknown) => readWidget(JSON.stringify(spec));

function formOf(spec: Record<string, unknown>) {
  const result = read({ type: "form", title: "Title", ...spec });
  if (result.spec?.type !== "form") throw new Error(result.error ?? "Expected form");
  return result.spec;
}

function panelOf(spec: Record<string, unknown>) {
  const result = read({ type: "panel", ...spec });
  if (result.spec?.type !== "panel") throw new Error(result.error ?? "Expected panel");
  return result.spec;
}

function compute(formula: string, fields: unknown[] = [], edits: [string, Value][] = []) {
  return evaluate(
    parseFormula(formula),
    resolveValues(panelOf({ fields, blocks: [NOTE] }), new Map(edits)),
  );
}

const EXACT = { normalizer: (value: string) => value };
const NOTE = { type: "text", text: "Note" };
const SPLIT = {
  type: "split",
  title: "Messages",
  total: 10000,
  labels: ["A", "B", "C"],
  shares: [23, 0],
};

const guide = readFileSync(resolve(skill, "SKILL.md"), "utf8");
const examples = Array.from(
  guide.matchAll(/```zvs-ui\r?\n([\s\S]*?)\r?\n```/gu),
  (match) => match[1] ?? "",
);

const form = examples.find((code) => code.includes('"type":"form"'));

test("each example shipped to agents matches a renderer component", () => {
  const formulas = readFileSync(resolve(skill, "references/formulas.md"), "utf8");
  const linked = Array.from(
    formulas.matchAll(/```zvs-ui\r?\n([\s\S]*?)\r?\n```/gu),
    (match) => match[1] ?? "",
  );
  const assets = readdirSync(resolve(skill, "assets")).map((file) =>
    readFileSync(resolve(skill, "assets", file), "utf8"),
  );
  expect(examples.length + linked.length).toBeGreaterThan(3);
  for (const code of [...examples, ...linked, ...assets])
    expect(readWidget(code).error, code).toBeUndefined();
});

test("every shipped example renders without a problem notice", () => {
  const assets = readdirSync(resolve(skill, "assets")).map((file) =>
    readFileSync(resolve(skill, "assets", file), "utf8"),
  );
  render(<ChatMarkdown allowWidgets content={[...examples, ...assets].map(fenced).join("\n\n")} />);
  expect(screen.queryByText(WIDGET_FAILED)).toBeNull();
  expect(screen.getAllByRole("button", { name: SEND_ANSWERS }).length).toBeGreaterThan(1);
});

test("a questionnaire sends the formatted reply only on submission without previewing it", async () => {
  const send = vi.fn(async () => true);
  const spec = parseWidget(form ?? "");
  if (spec?.type !== "form" || spec.fields[0]?.type !== "radio") throw new Error("Expected radio");
  const notes = "Extra {format} $&";
  const reply = spec.template
    .replace("{format}", spec.fields[0].options[0]!.label)
    .replace("{notes}", () => notes);
  const content = "```zvs-ui\n" + String(form) + "\n```";
  render(<ChatMarkdown allowWidgets content={content} onAnswers={send} />);
  const button = screen.getByRole("button", { name: SEND_ANSWERS });
  expect(screen.getByText(RECOMMENDED)).toBeTruthy();
  expect(button.matches(":disabled")).toBe(true);
  fireEvent.click(screen.getAllByRole("radio")[0]!);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: notes } });
  expect(document.body.textContent).not.toContain(reply);
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(send).toHaveBeenCalledWith(reply);
  expect((await screen.findByRole("button", { name: ANSWERS_SENT })).matches(":disabled")).toBe(
    true,
  );
});

test("a reply template gains omitted fields and rejects unknown ones", () => {
  const fields = [
    { type: "input", id: "teamSize", label: "Team" },
    { type: "input", id: "notes", label: "Notes", required: false },
  ];
  expect(formOf({ fields }).template).toBe("Title\nTeam — {teamSize}\nNotes — {notes}");
  expect(formOf({ fields, template: "Size {teamSize}" }).template).toBe(
    "Size {teamSize}\nNotes — {notes}",
  );
  expect(read({ type: "form", title: "T", fields, template: "{missing}" }).error).toContain(
    "missing",
  );
});

test("the requirements asset keeps answers after a failed send and asks conditional questions", async () => {
  const code = readFileSync(resolve(skill, "assets/questionnaire.example.json"), "utf8");
  const spec = parseWidget(code);
  if (spec?.type !== "form") throw new Error("Expected form");
  const labels = (id: string) => {
    const field = spec.fields.find((f) => f.id === id);
    return field && "options" in field ? field.options.map((o) => o.label) : [];
  };
  const send = vi
    .fn<(text: string) => Promise<boolean>>(async () => true)
    .mockResolvedValueOnce(false);
  render(<ChatMarkdown allowWidgets content={fenced(code)} onAnswers={send} />);
  expect(screen.getByText(remainingAnswers(4))).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: labels("access")[0]! }));
  expect(screen.getAllByRole("textbox")).toHaveLength(1);
  fireEvent.click(
    screen.getByRole("radio", { name: (name) => name.startsWith(labels("mode")[1]!) }),
  );
  expect(screen.getAllByRole("textbox")).toHaveLength(2);
  fireEvent.change(screen.getAllByRole("textbox")[0]!, { target: { value: "Linux" } });
  fireEvent.click(screen.getAllByRole("button")[0]!);
  fireEvent.click(await screen.findByText(labels("scale")[0]!));
  fireEvent.click(screen.getByRole("checkbox", { name: labels("channels")[0]! }));
  fireEvent.click(screen.getByRole("checkbox", { name: OTHER_OPTION }));
  fireEvent.change(screen.getAllByRole("textbox")[1]!, { target: { value: "Pager" } });
  const button = screen.getByRole("button", { name: SEND_ANSWERS });
  fireEvent.click(button);
  await screen.findByRole("alert");
  fireEvent.click(button);
  await screen.findByRole("button", { name: ANSWERS_SENT });
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
  expect(send.mock.calls[0]?.[0]).toContain("Linux");
  expect(send.mock.calls[0]?.[0]).toContain(`${labels("channels")[0]!}, Pager`);
});

test("a panel recalculates, reveals conditional blocks and resets", () => {
  const panel = examples.find((code) => code.includes('"type":"panel"'));
  render(<ChatMarkdown allowWidgets content={fenced(panel)} />);
  expect(screen.getByText(/^400\s/u)).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.change(screen.getByRole("slider"), { target: { value: "300" } });
  expect(screen.getByText((1200).toLocaleString("ru-RU") + " МБ", EXACT)).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain((1200).toLocaleString("ru-RU"));
  fireEvent.click(screen.getByRole("button", { name: RESET_PANEL }));
  expect(screen.getByText(/^400\s/u)).toBeTruthy();
  expect(screen.queryByRole("button", { name: RESET_PANEL })).toBeNull();
});

test("only closed assistant fences activate controls, and slider state survives more text", () => {
  const open = "```zvs-ui\n" + JSON.stringify(SPLIT) + "\n";
  const closed = open + "```";
  const { rerender } = render(<ChatMarkdown content={closed} />);
  expect(screen.queryByRole("slider")).toBeNull();
  for (const content of [open.slice(0, 20), open, open + "``"]) {
    rerender(<ChatMarkdown allowWidgets streaming content={content} />);
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(document.body.textContent).not.toContain("{");
    expect(screen.queryByRole("slider")).toBeNull();
  }
  rerender(<ChatMarkdown allowWidgets streaming content={closed} />);
  expect(screen.queryByRole("status")).toBeNull();
  const sliders = screen.getAllByRole("slider");
  expect(sliders).toHaveLength(3);
  fireEvent.change(sliders[1]!, { target: { value: "40" } });
  rerender(<ChatMarkdown allowWidgets content={closed + "\n\nMore"} />);
  expect(screen.getAllByRole("slider")[1]?.getAttribute("value")).toBe("40");
  expect(screen.getAllByText((6000).toLocaleString("ru-RU"), EXACT)).toHaveLength(1);
});

test("a form shows calculated values and submits them", async () => {
  const code = readFileSync(resolve(skill, "assets/brief.example.json"), "utf8");
  const send = vi.fn(async () => true);
  render(<ChatMarkdown allowWidgets content={fenced(code)} onAnswers={send} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "12" } });
  expect(screen.getAllByRole("status").map((node) => node.textContent)).toEqual([
    "24 мин",
    "48 мин",
  ]);
  expect(screen.getByText(/^72\s/u)).toBeTruthy();
  for (const input of screen.getAllByRole("textbox"))
    fireEvent.change(input, { target: { value: "Example" } });
  fireEvent.click(screen.getByRole("button", { name: SEND_ANSWERS }));
  await screen.findByRole("button", { name: ANSWERS_SENT });
  expect(send).toHaveBeenCalledWith(expect.stringMatching(/12.*24.*48/su));
});

test("form choices, text and named display values chain in either declaration order", () => {
  const fields = [
    { type: "textarea", id: "summary", label: "Summary", derive: { template: "{plan} · {total}" } },
    { type: "select", id: "plan", label: "Plan", options: ["Small", "Large"], derive: "tier" },
    {
      type: "checkboxes",
      id: "extras",
      label: "Extras",
      options: ["A", "B"],
      derive: { when: "tier", equals: "Large", then: ["A", "B"], else: ["A"] },
    },
    {
      type: "radio",
      id: "tier",
      label: "Tier",
      options: ["Small", "Large"],
      derive: { when: "name", equals: "X", then: "Large", else: "Small" },
    },
    { type: "input", id: "name", label: "Name" },
  ];
  const spec = parseWidget(
    JSON.stringify({
      type: "form",
      title: "Plan",
      fields,
      template: "{name} {tier} {plan} {extras} {summary}",
      blocks: [
        { type: "metrics", items: [{ id: "total", label: "Total", value: ["extras", "*", 4] }] },
      ],
    }),
  );
  if (spec?.type !== "form") throw new Error("Expected form");
  expect(formatAnswers(spec, resolveValues(spec, new Map([["name", "X"]])))).toBe(
    "X Large Large A, B Large · 8",
  );
  expect(formatAnswers(spec, resolveValues(spec, new Map([["name", "Y"]])))).toBe(
    "Y Small Small A Small · 4",
  );
});

test("one edit propagates across controls, diagrams, fills and trends", () => {
  const spec = {
    type: "panel",
    title: "Example",
    controls: [
      { type: "input", id: "name", label: "Name", value: "A" },
      {
        type: "checkbox",
        id: "flag",
        label: "Flag",
        value: false,
        derive: { when: "name", equals: "X", then: true, else: false },
      },
      {
        type: "select",
        id: "size",
        label: "Size",
        value: 2,
        options: [
          { label: "S", value: 2 },
          { label: "L", value: 4 },
        ],
        derive: { when: "flag", equals: true, then: 4, else: 2 },
      },
      {
        type: "input",
        id: "caption",
        label: "Caption",
        value: "",
        derive: { template: "{name} {size}" },
      },
    ],
    blocks: [
      {
        type: "bars",
        items: [{ id: "amount", label: "Amount", value: ["size", "*", 10], unit: "kg" }],
      },
      {
        type: "trend",
        items: [
          { label: "Before", value: 1 },
          { label: "After", value: "amount", unit: "pt" },
        ],
      },
      {
        type: "compare",
        items: [
          { title: "First", detail: "{caption}" },
          { title: "Second", detail: "{name}" },
        ],
      },
      { type: "flow", steps: [{ title: "Start" }, { title: "End {amount}" }] },
      { type: "metrics", items: [{ label: "Selection", value: { template: "Plan {caption}" } }] },
      {
        type: "split",
        title: "Split",
        total: 10,
        labels: ["A", "B", "C"],
        shares: [5, 10],
        note: "Note",
        linkedTotal: "amount",
        linkedShares: ["amount", 10],
      },
    ],
  };
  render(<ChatMarkdown allowWidgets content={"```zvs-ui\n" + JSON.stringify(spec) + "\n```"} />);
  expect(screen.getByText("End 20")).toBeTruthy();
  fireEvent.change(screen.getAllByRole("textbox")[0]!, { target: { value: "X" } });
  for (const label of ["X L", "End 40", "40 kg", "40 pt", "Plan X L"])
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("slider").map((s) => s.getAttribute("value"))).toEqual([
    "40",
    "40",
    "10",
  ]);
});

test("cycles, duplicate output ids and unknown references stay inert", () => {
  for (const [id, value] of [
    ["total", "input"],
    ["input", 1],
    ["total", "missing"],
  ]) {
    expect(
      parseWidget(
        JSON.stringify({
          type: "panel",
          title: "Example",
          controls: [
            { type: "slider", id: "input", label: "Input", min: 0, max: 10, value: "total" },
          ],
          blocks: [{ type: "bars", items: [{ id, label: "Value", value }] }],
        }),
      ),
    ).toBeNull();
  }
});

test("formulas cover arithmetic, logic, functions and missing values", () => {
  const fields = [
    { type: "number", id: "size", label: "Size", value: 4 },
    { type: "number", id: "qty", label: "Qty", value: 0 },
    { type: "number", id: "empty", label: "Empty" },
    { type: "input", id: "name", label: "Name", value: "X" },
    { type: "date", id: "start", label: "Start", value: "2026-12-25" },
    { type: "date", id: "end", label: "End", value: "2027-01-04" },
    {
      type: "checkboxes",
      id: "extras",
      label: "Extras",
      options: [
        { label: "A", value: 10 },
        { label: "B", value: 25 },
      ],
      value: ["A", "B"],
    },
    {
      type: "select",
      id: "plan",
      label: "Plan",
      options: [
        { label: "Small", value: 1 },
        { label: "Large", value: 2 },
      ],
      value: 2,
    },
  ];
  const cases: [string, Value | undefined][] = [
    ["2+3*4", 14],
    ["(2+3)*4", 20],
    ["10-4-3", 3],
    ["2^3^2", 512],
    ["-2^2", -4],
    ["size/qty", undefined],
    ["empty+1", undefined],
    ["round(size/3, 2)", 1.33],
    ["max(size, 9, 2)", 9],
    ["avg(2, 4)", 3],
    ["end-start", 10],
    ["extras*2", 70],
    ["extras = 'B'", true],
    ["extras = 'C'", false],
    ["plan = 'Large' and plan = 2", true],
    ["plan != 'Large'", false],
    ["if(size >= 4 and name = 'X', 'yes', 'no')", "yes"],
    ["if(empty > 1, 1, 2)", 2],
    ["size > 5 or qty = 0", true],
  ];
  for (const [formula, expected] of cases)
    expect(compute(formula, fields), formula).toEqual(expected);
  for (const broken of ["", "1+", "(1", "run()", "constructor(1)", "a.b", "1 2", "if(1,2)"])
    expect(() => parseFormula(broken), broken).toThrow();
  expect(() => parseFormula("(".repeat(400))).toThrow();
});

test("likely authoring slips still render", () => {
  const items = [
    { label: "A", value: 1 },
    { label: "B", value: 2 },
  ];
  for (const spec of [
    { type: "bars", title: "Top level", items },
    { type: "trend", items },
    { type: "metrics", items: [{ label: "Range", value: "10-20", unit: null }] },
    {
      type: "compare",
      title: "Options",
      items: [
        { title: "A", icon: "unknown" },
        { title: "B", detail: "b".repeat(400) },
      ],
    },
    {
      type: "panel",
      controls: [{ type: "slider", id: "a", label: "A", min: 0, max: 1, value: 0.5 }],
    },
    { type: "panel", fields: [{ type: "select", id: "a", label: "A", options: ["x", "y"] }] },
    { type: "split", title: "T", total: 10, labels: ["a", "b", "c"], shares: [1, 2] },
  ])
    expect(read(spec).error, JSON.stringify(spec)).toBeUndefined();
  expect(parseWidget('{"type":"text","text":"a, ]",}')).not.toBeNull();
  const metrics = panelOf({
    blocks: [{ type: "metrics", items: [{ label: "DB", value: "CI/CD" }] }],
  });
  const block = metrics.blocks[0];
  if (block?.type !== "metrics") throw new Error("Expected metrics");
  expect(exprText(block.items[0]!.value, resolveValues(metrics, new Map()))).toBe("CI/CD");
});

test("the shorter legacy arithmetic form keeps working", () => {
  const panel = panelOf({
    controls: [
      { type: "slider", id: "files", label: "Files", min: 1, max: 9, value: 3 },
      { type: "slider", id: "total", label: "Total", min: 0, max: 20, value: ["files", "*", 9] },
    ],
  });
  expect(resolveValues(panel, new Map()).number("total")).toBe(20);
});

test("problems name the exact place and can be reported to the model", async () => {
  const spec = {
    type: "panel",
    blocks: [{ type: "bars", items: [{ label: "A", value: "total*2" }] }],
  };
  const { error } = read(spec);
  expect(error).toBe('unknown id "total"');
  expect(read({ type: "chart" }).error).toContain("bars");
  expect(read({ type: "bars", items: [{ value: 1 }] }).error).toContain("blocks.0.items.0.label");
  const send = vi.fn(async () => true);
  render(<ChatMarkdown allowWidgets content={fenced(spec)} onAnswers={send} />);
  expect(screen.getByText(WIDGET_FAILED)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: REQUEST_FIX }));
  expect(send).toHaveBeenCalledWith(fixRequest(error ?? ""));
});

test("hidden questions are neither required nor sent", () => {
  const spec = formOf({
    fields: [
      { type: "radio", id: "mode", label: "Mode", options: ["Local", "Server"] },
      { type: "input", id: "host", label: "Host", showIf: "mode = 'Server'" },
    ],
    template: "Mode {mode}\nHost {host}",
  });
  const local = resolveValues(
    spec,
    new Map([
      ["mode", "Local"],
      ["host", "stale"],
    ]),
  );
  expect(formatAnswers(spec, local)).toBe("Mode Local");
  const server = resolveValues(spec, new Map([["mode", "Server"]]));
  expect(unanswered(spec, server).map((f) => f.id)).toEqual(["host"]);
  expect(formatAnswers(spec, server)).toBeNull();
});

test("a number outside its bounds is not accepted as an answer", () => {
  const spec = formOf({ fields: [{ type: "number", id: "n", label: "N", min: 1, max: 10 }] });
  const answer = (raw: string) => formatAnswers(spec, resolveValues(spec, new Map([["n", raw]])));
  expect(answer("2,5")).toBe("Title\nN — 2,5");
  for (const raw of ["", "11", "0", "abc"]) expect(answer(raw)).toBeNull();
});

test("an answered form stays closed after the dialog is reopened", () => {
  const fields = [
    { type: "input", id: "name", label: "Name" },
    { type: "input", id: "goal", label: "Goal", required: false },
  ];
  const source = { type: "form", title: "Brief", fields };
  const spec = formOf(source);
  const reply =
    formatAnswers({ ...spec, title: "Brief" }, resolveValues(spec, new Map([["name", "X"]]))) ?? "";
  expect(isReplyTo(spec, reply)).toBe(true);
  expect(isReplyTo(spec, "Something else")).toBe(false);
  const { rerender } = render(
    <ChatMarkdown allowWidgets content={fenced(source)} reply="Something else" />,
  );
  expect(screen.getAllByRole("textbox")).toHaveLength(2);
  rerender(
    <ChatMarkdown allowWidgets content={fenced(source)} reply={"Brief\nName — X\nGoal — —"} />,
  );
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText(ANSWERS_SENT)).toBeTruthy();
});

test("a table sorts by column, calculates cells and keeps the total last", () => {
  render(
    <ChatMarkdown
      allowWidgets
      content={fenced({
        type: "table",
        columns: ["Name", "Cost"],
        rows: [
          ["B", 10],
          ["A", "=3*3"],
          ["C", null],
        ],
        total: ["Sum", "=10+9"],
      })}
    />,
  );
  const names = () => screen.getAllByRole("row").map((row) => row.firstElementChild?.textContent);
  expect(names()).toEqual(["Name", "B", "A", "C", "Sum"]);
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(names()).toEqual(["Name", "A", "B", "C", "Sum"]);
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(names()).toEqual(["Name", "C", "B", "A", "Sum"]);
  expect(screen.getByRole("cell", { name: "19" })).toBeTruthy();
});

test("a quiz checks the choice locally and tabs keep their state", () => {
  render(
    <ChatMarkdown
      allowWidgets
      content={fenced({
        type: "tabs",
        tabs: [
          {
            label: "Quiz",
            blocks: [
              {
                type: "quiz",
                question: "2+2",
                options: ["3", "4"],
                answer: "4",
                explanation: "Sum",
              },
            ],
          },
          { label: "Steps", blocks: [{ type: "checklist", items: ["One"] }] },
        ],
      })}
    />,
  );
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  fireEvent.click(screen.getByRole("button", { name: CHECK_ANSWER }));
  expect(screen.getByText(QUIZ_WRONG)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Steps" }));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("radio", { name: "Quiz" }));
  fireEvent.click(screen.getByRole("radio", { name: "4" }));
  fireEvent.click(screen.getByRole("button", { name: CHECK_ANSWER }));
  expect(screen.getByText(QUIZ_CORRECT)).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Steps" }));
  expect(screen.getByRole("checkbox").matches(":checked")).toBe(true);
});

test("invalid payloads are rejected and unknown keys never reach the renderer", () => {
  for (const code of [
    "{",
    " ".repeat(MAX_SPEC_LENGTH) + JSON.stringify(SPLIT),
    JSON.stringify({ ...SPLIT, shares: [51, 50] }),
    JSON.stringify({ ...SPLIT, total: -1 }),
    JSON.stringify({ type: "html" }),
  ])
    expect(parseWidget(code)).toBeNull();
  expect(JSON.stringify(read({ ...SPLIT, onChange: "run()" }).spec)).not.toContain("run()");
});

test("allocations preserve totals even when shares produce fractional counts", () => {
  expect(splitCounts(10000, [23, 0])).toEqual([2300, 0, 7700]);
  expect(splitCounts(1, [50, 50])).toEqual([1, 0, 0]);
  expect(splitCounts(7, [25, 25])).toEqual([2, 2, 3]);
});
