import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { SEND_ANSWERS, ANSWERS_SENT } from "../../src/renderer/features/chat/widgets/Questionnaire";
import ChatMarkdown from "../../src/renderer/features/chat/ChatMarkdown";
import {
  calculate,
  parseWidget,
  splitCounts,
  resolveValues,
  formatAnswers,
} from "../../src/renderer/features/chat/widgets/spec";
import { RECOMMENDED } from "../../src/renderer/features/chat/questionCopy";

const guide = readFileSync(
  resolve(import.meta.dirname, "../../../../crates/zvs-host/skills/chat-ui/SKILL.md"),
  "utf8",
);
const [form, ...examples] = Array.from(
  guide.matchAll(/```zvs-ui\r?\n([\s\S]*?)\r?\n```/gu),
  (match) => match[1] ?? "",
);

test("each example shipped to agents matches a renderer component", () => {
  const dir = resolve(import.meta.dirname, "../../../../crates/zvs-host/skills/chat-ui/assets");
  for (const file of readdirSync(dir))
    expect(parseWidget(readFileSync(resolve(dir, file), "utf8")), file).not.toBeNull();
  expect(examples.map((code) => parseWidget(code)?.type)).toEqual([
    "split",
    "compare",
    "flow",
    "panel",
    "panel",
  ]);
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

test("a reply template must include every field exactly once", () => {
  const spec = parseWidget(form ?? "");
  expect(spec?.type).toBe("form");
  for (const template of ["{format}", "{format} {notes} {notes}", "{format} {notes} {missing}"]) {
    expect(parseWidget(JSON.stringify({ ...spec, template }))).toBeNull();
  }
});

test("the requirements asset preserves multiple choices and notes after a failed send", async () => {
  const code = readFileSync(
    resolve(
      import.meta.dirname,
      "../../../../crates/zvs-host/skills/chat-ui/assets/questionnaire.example.json",
    ),
    "utf8",
  );
  const spec = parseWidget(code);
  if (spec?.type !== "form") throw new Error("Expected form");
  const send = vi.fn(async () => true).mockResolvedValueOnce(false);
  const content = "```zvs-ui\n" + code + "\n```";
  render(<ChatMarkdown allowWidgets content={content} onAnswers={send} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Notes" } });
  for (const field of spec.fields) {
    if (!("options" in field)) continue;
    if (field.type === "select") {
      fireEvent.click(screen.getAllByRole("button")[0]!);
      fireEvent.click(await screen.findByText(field.options[0]!.label));
    } else {
      const role = field.type === "radio" ? "radio" : "checkbox";
      fireEvent.click(screen.getByRole(role, { name: field.options[0]!.label }));
      if (role === "checkbox")
        fireEvent.click(
          screen.getByRole(role, { name: (name) => name.startsWith(field.options[1]!.label) }),
        );
    }
  }
  const button = screen.getByRole("button", { name: SEND_ANSWERS });
  fireEvent.click(button);
  await screen.findByRole("alert");
  fireEvent.click(button);
  await screen.findByRole("button", { name: ANSWERS_SENT });
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
});

test("the guide composes reactive controls and calculated values", async () => {
  render(
    <ChatMarkdown
      allowWidgets
      content={examples.map((e) => "```zvs-ui\n" + e + "\n```").join("\n\n")}
    />,
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Project X" } });
  expect(screen.getByText(/Project X/u)).toBeTruthy();
  const panel = parseWidget(examples[3] ?? "");
  if (panel?.type !== "panel") throw new Error("Expected interactive example");
  const select = panel.controls.find((c) => c.type === "select");
  if (!select) throw new Error("Expected select");
  fireEvent.click(screen.getAllByText(select.options[0]!.label)[0]!);
  fireEvent.click(await screen.findByText(select.options[1]!.label));
  expect(screen.getByText(/^800\s/u)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("checkbox").matches(":checked")).toBe(false);
});

test("only closed assistant fences activate controls, and slider state survives more text", () => {
  const open = "```zvs-ui\n" + String(examples[0]) + "\n";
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
  expect(
    screen.getAllByText((6000).toLocaleString("ru-RU"), { normalizer: (value) => value }),
  ).toHaveLength(2);
});

test("a form updates its preview and submits the same linked slider values", async () => {
  const code = readFileSync(
    resolve(
      import.meta.dirname,
      "../../../../crates/zvs-host/skills/chat-ui/assets/brief.example.json",
    ),
    "utf8",
  );
  const send = vi.fn(async () => true);
  render(<ChatMarkdown allowWidgets content={"```zvs-ui\n" + code + "\n```"} onAnswers={send} />);
  const [slides, minutes, practice] = screen.getAllByRole("slider");
  fireEvent.change(slides!, { target: { value: "12" } });
  expect(minutes!.getAttribute("value")).toBe("24");
  expect(practice!.getAttribute("value")).toBe("48");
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
    expect(screen.getByText(label)).toBeTruthy();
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

test("expressions use only declared numeric controls and handle zero divisors", () => {
  const values = new Map([
    ["size", 4],
    ["qty", 0],
  ]);
  expect(calculate(["size", "*", 3], values)).toBe(12);
  expect(calculate(["size", "/", "qty"], values)).toBeNull();
  const items = [{ label: "Total", value: ["missing", "*", 2] }];
  expect(
    parseWidget(
      JSON.stringify({ type: "panel", title: "Example", blocks: [{ type: "metrics", items }] }),
    ),
  ).toBeNull();
});

test("invalid and executable payloads stay inert", () => {
  const spec = parseWidget(examples[0] ?? "");
  for (const code of [
    "{",
    " ".repeat(12001) + String(examples[0]),
    JSON.stringify({ ...spec, shares: [51, 50] }),
    JSON.stringify({ ...spec, onChange: "run()" }),
    JSON.stringify({ ...spec, total: -1 }),
    JSON.stringify({ type: "html" }),
  ]) {
    expect(parseWidget(code)).toBeNull();
  }
});

test("allocations preserve totals even when shares produce fractional counts", () => {
  expect(splitCounts(10000, [23, 0])).toEqual([2300, 0, 7700]);
  expect(splitCounts(1, [50, 50])).toEqual([1, 0, 0]);
  expect(splitCounts(7, [25, 25])).toEqual([2, 2, 3]);
});
