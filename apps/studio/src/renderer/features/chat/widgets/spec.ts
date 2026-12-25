import { z } from "zod";
import {
  FormulaError,
  call,
  constant,
  isOperator,
  parseFormula,
  placeholders,
  references,
  type Expr,
} from "./formula";

export const MAX_SPEC_LENGTH = 20_000;
const MAX_NUMBER = 1e12;
const MAX_NESTING = 12;
const MAX_PROBLEMS = 5;
const RESERVED = new Set(["and", "or", "true", "false"]);

export const ICONS = [
  "alert",
  "bolt",
  "book",
  "brain",
  "chart",
  "check",
  "chip",
  "clock",
  "cloud",
  "code",
  "database",
  "document",
  "folder",
  "globe",
  "key",
  "lock",
  "mail",
  "money",
  "phone",
  "server",
  "settings",
  "shield",
  "star",
  "users",
] as const;

const label = z.string().trim().min(1).max(160);
const text = z.string().trim().min(1).max(1000);
const id = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/u, "use a latin letter, then letters, digits or _")
  .refine((value) => !RESERVED.has(value), "this id is reserved");
const number = z.number().min(-MAX_NUMBER).max(MAX_NUMBER);

function toExpr(raw: unknown, depth = 0): Expr {
  if (depth > MAX_NESTING) throw new FormulaError("the expression is nested too deeply");
  if (typeof raw === "boolean") return constant(raw);
  if (typeof raw === "number") {
    if (Math.abs(raw) > MAX_NUMBER) throw new FormulaError("the number is too large");
    return constant(raw);
  }
  if (typeof raw === "string") {
    if (raw.length > 500) throw new FormulaError("the formula is too long");
    return parseFormula(raw.trim().replace(/^=/u, ""));
  }
  if (Array.isArray(raw) && raw.length === 3 && isOperator(raw[1]))
    return call(raw[1], [toExpr(raw[0], depth + 1), toExpr(raw[2], depth + 1)]);
  const template = z.object({ template: text }).safeParse(raw);
  if (template.success) return { op: "template", text: template.data.template };
  const branch = z
    .object({
      when: id,
      equals: z.union([label, number, z.boolean()]),
      then: z.union([text, number, z.boolean(), z.array(label).max(16)]),
      else: z.union([text, number, z.boolean(), z.array(label).max(16)]),
    })
    .safeParse(raw);
  if (!branch.success) throw new FormulaError("expected a number, an id or a formula string");
  return call("if", [
    call("==", [{ op: "ref", id: branch.data.when }, constant(branch.data.equals)]),
    constant(branch.data.then),
    constant(branch.data.else),
  ]);
}

const binding = z.unknown().transform((raw, context): Expr => {
  try {
    return toExpr(raw);
  } catch (error) {
    context.addIssue({
      code: "custom",
      message: error instanceof FormulaError ? error.message : "invalid formula",
    });
    return z.NEVER;
  }
});

const caption = z.unknown().transform((raw, context): Expr => {
  if (typeof raw === "string" && !raw.startsWith("=") && !references(formulaOrText(raw)).length)
    return { op: "template", text: raw.slice(0, 1000) };
  const parsed = typeof raw === "string" ? formulaOrText(raw) : binding.safeParse(raw).data;
  if (parsed) return parsed;
  context.addIssue({ code: "custom", message: "expected text, a number or a formula" });
  return z.NEVER;
});

function formulaOrText(raw: string): Expr {
  try {
    return toExpr(raw);
  } catch {
    return { op: "template", text: raw.slice(0, 1000) };
  }
}

const cell = z
  .union([z.string().max(1000), z.number(), z.boolean(), z.null()])
  .transform((raw, context): Expr => {
    if (raw === null) return constant("");
    if (typeof raw !== "string") return constant(raw);
    if (!raw.startsWith("=")) return { op: "template", text: raw };
    const parsed = binding.safeParse(raw);
    if (parsed.success) return parsed.data;
    context.addIssue({
      code: "custom",
      message: parsed.error.issues[0]?.message ?? "invalid formula",
    });
    return z.NEVER;
  });

const visible = { showIf: binding.optional() };
const block = { ...visible, title: label.optional() };
const item = { id: id.optional(), label, value: binding, unit: label.optional() };
const node = z.object({ title: label, detail: text.optional() });
const share = z.int().min(0).max(100);
const tone = z.enum(["info", "warning", "error"]).catch("info");

const trend = z
  .object({
    ...block,
    type: z.literal("trend"),
    unit: label.optional(),
    items: z.array(z.object(item)).min(2).max(24).optional(),
    labels: z.array(label).min(2).max(24).optional(),
    series: z
      .array(z.object({ label, values: z.array(binding).min(2).max(24) }))
      .min(1)
      .max(4)
      .optional(),
  })
  .transform(({ items, labels, series, unit, ...rest }, context) => {
    if (items)
      return {
        ...rest,
        labels: items.map((entry) => entry.label),
        lines: [
          {
            label: undefined,
            points: items.map((entry) => ({
              id: entry.id,
              value: entry.value,
              unit: entry.unit ?? unit,
            })),
          },
        ],
      };
    if (labels && series?.every((line) => line.values.length === labels.length))
      return {
        ...rest,
        labels,
        lines: series.map((line) => ({
          label: line.label,
          points: line.values.map((value) => ({ id: undefined, value, unit })),
        })),
      };
    context.addIssue({
      code: "custom",
      message: "give items, or labels with series that have one value per label",
    });
    return z.NEVER;
  });

const leaves = [
  z.object({ ...block, type: z.literal("text"), id: id.optional(), text }),
  z.object({
    ...block,
    type: z.literal("metrics"),
    items: z
      .array(z.object({ ...item, value: caption, note: text.optional() }))
      .min(1)
      .max(12),
  }),
  z.object({ ...block, type: z.literal("bars"), items: z.array(z.object(item)).min(1).max(20) }),
  z.object({ ...block, type: z.literal("share"), items: z.array(z.object(item)).min(2).max(8) }),
  z.object({
    ...block,
    type: z.literal("progress"),
    items: z
      .array(z.object({ ...item, max: binding.default(constant(100)) }))
      .min(1)
      .max(12),
  }),
  z.object({
    ...visible,
    type: z.literal("split"),
    title: label,
    total: z.int().min(1).max(1_000_000),
    labels: z
      .tuple([label, label, label])
      .refine((labels) => new Set(labels).size === 3, "labels must be distinct"),
    shares: z
      .tuple([share, share])
      .refine(([a, b]) => a + b <= 100, "the sum of shares must not exceed 100"),
    note: text.optional(),
    linkedTotal: binding.optional(),
    linkedShares: z.tuple([binding, binding]).optional(),
  }),
  z.object({
    ...block,
    type: z.literal("compare"),
    items: z
      .array(
        z.object({
          title: label,
          icon: z.enum(ICONS).optional().catch(undefined),
          detail: text.optional(),
          example: text.optional(),
          note: text.optional(),
          pros: z.array(text).max(8).default([]),
          cons: z.array(text).max(8).default([]),
          recommended: z.boolean().default(false),
        }),
      )
      .min(2)
      .max(8),
  }),
  z.object({
    ...block,
    type: z.literal("flow"),
    steps: z
      .array(node.extend({ branches: z.array(node.extend({ label })).min(2).max(4).optional() }))
      .min(2)
      .max(16),
  }),
  z.object({
    ...block,
    type: z.literal("timeline"),
    items: z
      .array(
        node.extend({
          time: label.optional(),
          status: z.enum(["done", "active", "planned"]).optional().catch(undefined),
        }),
      )
      .min(2)
      .max(20),
  }),
  z
    .object({
      ...block,
      type: z.literal("table"),
      columns: z
        .array(
          z.union([
            label.transform((value) => ({ label: value, align: undefined })),
            z.object({ label, align: z.enum(["left", "right"]).optional().catch(undefined) }),
          ]),
        )
        .min(2)
        .max(8),
      rows: z.array(z.array(cell).min(1)).min(1).max(50),
      total: z.array(cell).optional(),
    })
    .refine(
      (table) =>
        [...table.rows, table.total ?? []].every((row) => row.length <= table.columns.length),
      "a row has more cells than there are columns",
    ),
  z.object({ ...block, type: z.literal("callout"), tone, text }),
  z.object({
    ...block,
    type: z.literal("checklist"),
    items: z
      .array(
        z.union([
          label.transform((value) => ({ label: value, detail: undefined, checked: false })),
          z.object({ label, detail: text.optional(), checked: z.boolean().default(false) }),
        ]),
      )
      .min(1)
      .max(20),
  }),
  z
    .object({
      ...block,
      type: z.literal("quiz"),
      question: text,
      options: z
        .array(label)
        .min(2)
        .max(6)
        .refine((options) => new Set(options).size === options.length, "options must be distinct"),
      answer: label,
      explanation: text.optional(),
    })
    .refine((quiz) => quiz.options.includes(quiz.answer), "answer must match one of the options"),
] as const;

const LEAF_TYPES = [
  "text",
  "metrics",
  "bars",
  "trend",
  "share",
  "progress",
  "split",
  "compare",
  "flow",
  "timeline",
  "table",
  "callout",
  "checklist",
  "quiz",
] as const;
const BLOCK_TYPES: readonly string[] = [...LEAF_TYPES, "tabs"];

export type LeafBlock = z.infer<(typeof leaves)[number]> | z.infer<typeof trend>;
const leaf = z.discriminatedUnion("type", [...leaves, trend], {
  error: `unknown block type, use ${LEAF_TYPES.join(", ")}`,
});
const tabs = z.object({
  ...block,
  type: z.literal("tabs"),
  tabs: z
    .array(z.object({ label, blocks: z.array(leaf).min(1).max(12) }))
    .min(2)
    .max(6),
});
export type Block = LeafBlock | z.infer<typeof tabs>;
const anyBlock = z.discriminatedUnion("type", [...leaves, trend, tabs], {
  error: `unknown block type, use ${BLOCK_TYPES.join(", ")}`,
});
const blocks = z.array(anyBlock).max(16).default([]);

const option = z.union([
  label.transform((value) => ({
    label: value,
    value: value as string | number,
    detail: undefined,
    recommended: false,
  })),
  z
    .object({
      label,
      value: z.union([number, label]).optional(),
      detail: text.optional(),
      recommended: z.boolean().default(false),
    })
    .transform((choice) => ({
      label: choice.label,
      value: choice.value ?? choice.label,
      detail: choice.detail,
      recommended: choice.recommended,
    })),
]);
const options = z
  .array(option)
  .min(2)
  .max(30)
  .refine(
    (items) =>
      new Set(items.map((choice) => choice.label)).size === items.length &&
      new Set(items.map((choice) => choice.value)).size === items.length,
    "option labels and values must be distinct",
  );

const question = {
  ...visible,
  id,
  label,
  hint: text.optional(),
  section: label.optional(),
  required: z.boolean().default(true),
  derive: binding.optional(),
};
const field = z.discriminatedUnion(
  "type",
  [
    z.object({
      ...question,
      type: z.enum(["input", "textarea"]),
      placeholder: text.optional(),
      value: z.string().max(2000).optional(),
    }),
    z
      .object({
        ...question,
        type: z.literal("number"),
        placeholder: text.optional(),
        min: number.optional(),
        max: number.optional(),
        unit: label.optional(),
        value: number.optional(),
      })
      .refine(
        (f) => f.min === undefined || f.max === undefined || f.min < f.max,
        "min must be below max",
      ),
    z.object({ ...question, type: z.literal("date"), value: z.iso.date().optional() }),
    z.object({ ...question, type: z.literal("checkbox"), value: z.boolean().default(false) }),
    z
      .object({
        ...question,
        type: z.literal("slider"),
        min: number,
        max: number,
        step: number.positive().optional(),
        unit: label.optional(),
        value: binding.optional(),
      })
      .refine((f) => f.min < f.max, "min must be below max")
      .transform(({ value, ...f }) => ({
        ...f,
        step:
          f.step ??
          (Number.isInteger(f.min) && Number.isInteger(f.max) ? 1 : (f.max - f.min) / 100),
        value: value?.op === "value" && typeof value.value === "number" ? value.value : f.min,
        derive: f.derive ?? (value?.op === "value" ? undefined : value),
      })),
    z
      .object({
        ...question,
        type: z.enum(["radio", "select"]),
        options,
        other: z.boolean().default(false),
        value: z.union([number, z.string()]).optional(),
      })
      .refine(
        (f) => f.options.filter((choice) => choice.recommended).length <= 1,
        "recommend at most one option",
      ),
    z.object({
      ...question,
      type: z.literal("checkboxes"),
      options,
      other: z.boolean().default(false),
      value: z.array(z.string()).optional(),
    }),
  ],
  {
    error:
      "unknown field type, use input, textarea, number, date, checkbox, slider, radio, select, checkboxes",
  },
);

const panel = z.object({
  type: z.literal("panel"),
  title: label.optional(),
  fields: z.array(field).max(16).default([]),
  blocks,
});
const form = z.object({
  type: z.literal("form"),
  title: label,
  fields: z.array(field).min(1).max(24),
  blocks,
  template: z.string().trim().min(1).max(4000).optional(),
});
const schema = z.discriminatedUnion("type", [panel, form], {
  error: `unknown component type, use form, panel, ${BLOCK_TYPES.join(", ")}`,
});

export type Panel = z.infer<typeof panel>;
export type AnswerForm = Omit<z.infer<typeof form>, "template"> & { readonly template: string };
export type Widget = Panel | AnswerForm;
export type Field = Widget["fields"][number];
export type BlockOf<T extends Block["type"]> = Extract<Block, { type: T }>;
export type WidgetResult =
  | { readonly spec: Widget; readonly error?: undefined }
  | { readonly spec?: undefined; readonly error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === null ? [] : [[key, withoutNulls(entry)]],
    ),
  );
}

function prepare(raw: unknown): unknown {
  const data = withoutNulls(raw);
  if (!isRecord(data)) return data;
  if (typeof data["type"] === "string" && BLOCK_TYPES.includes(data["type"]))
    return { type: "panel", blocks: [data] };
  return data["fields"] === undefined && data["controls"] !== undefined
    ? { ...data, fields: data["controls"] }
    : data;
}

function parseJson(code: string): unknown {
  try {
    return JSON.parse(code);
  } catch (error) {
    const repaired = code.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/gu, "$1");
    if (repaired === code) throw error;
    return JSON.parse(repaired);
  }
}

export interface NamedValue {
  readonly id: string | undefined;
  readonly field?: Field;
  readonly expr: Expr | undefined;
}

function leafValues(item: LeafBlock): NamedValue[] {
  switch (item.type) {
    case "text":
      return [{ id: item.id, expr: { op: "template", text: item.text } }];
    case "metrics":
    case "bars":
    case "share":
      return item.items.map((entry) => ({ id: entry.id, expr: entry.value }));
    case "progress":
      return item.items.flatMap((entry) => [
        { id: entry.id, expr: entry.value },
        { id: undefined, expr: entry.max },
      ]);
    case "trend":
      return item.lines.flatMap((line) =>
        line.points.map((point) => ({ id: point.id, expr: point.value })),
      );
    case "split":
      return [item.linkedTotal, ...(item.linkedShares ?? [])].map((expr) => ({
        id: undefined,
        expr,
      }));
    case "table":
      return [...item.rows, item.total ?? []].flat().map((expr) => ({ id: undefined, expr }));
    default:
      return [];
  }
}

export function namedValues(spec: Pick<Widget, "fields" | "blocks">): NamedValue[] {
  return [
    ...spec.fields.map((f) => ({ id: f.id, field: f, expr: f.derive })),
    ...spec.blocks.flatMap((item) =>
      item.type === "tabs"
        ? item.tabs.flatMap((tab) => tab.blocks.flatMap(leafValues))
        : leafValues(item),
    ),
  ];
}

function conditions(spec: Pick<Widget, "fields" | "blocks">): Expr[] {
  return spec.blocks.flatMap((item) => [
    ...(item.showIf ? [item.showIf] : []),
    ...(item.type === "tabs"
      ? item.tabs.flatMap((tab) => tab.blocks.flatMap((child) => child.showIf ?? []))
      : []),
  ]);
}

function dependencyProblem(spec: Pick<Widget, "fields" | "blocks">): string | null {
  const values = namedValues(spec);
  const known = new Map<string, NamedValue>();
  for (const value of values) {
    if (value.id === undefined) continue;
    if (known.has(value.id)) return `duplicate id "${value.id}"`;
    known.set(value.id, value);
  }
  const needs = (value: NamedValue) =>
    [value.expr, value.field?.showIf].flatMap((expr) =>
      expr === undefined
        ? []
        : expr.op === "template"
          ? placeholders(expr.text).filter((key) => known.has(key))
          : references(expr),
    );
  const missing = [...values.flatMap(needs), ...conditions(spec).flatMap(references)].find(
    (key) => !known.has(key),
  );
  if (missing !== undefined) return `unknown id "${missing}"`;
  const done = new Set<NamedValue>();
  const open = new Set<NamedValue>();
  const cyclic = (value: NamedValue): boolean => {
    if (open.has(value)) return true;
    if (done.has(value)) return false;
    open.add(value);
    const found = needs(value).some((key) => cyclic(known.get(key)!));
    open.delete(value);
    done.add(value);
    return found;
  };
  const loop = values.find(cyclic);
  return loop ? `circular reference at "${loop.id ?? "value"}"` : null;
}

function readableMetrics<T extends Pick<Widget, "fields" | "blocks">>(spec: T, raw: unknown): T {
  const known = new Set(namedValues(spec).flatMap((value) => value.id ?? []));
  const relax = <B extends Block>(item: B, source: unknown): B => {
    if (!isRecord(source)) return item;
    if (item.type === "tabs") {
      const tabs = source["tabs"] as { blocks: unknown[] }[];
      return {
        ...item,
        tabs: item.tabs.map((tab, i) => ({
          ...tab,
          blocks: tab.blocks.map((child, j) => relax(child, tabs[i]?.blocks[j])),
        })),
      };
    }
    if (item.type !== "metrics") return item;
    const items = source["items"] as { value?: unknown }[];
    return {
      ...item,
      items: item.items.map((entry, i) => {
        const value = items[i]?.value;
        return typeof value === "string" &&
          references(entry.value).length > 0 &&
          !references(entry.value).some((key) => known.has(key))
          ? { ...entry, value: { op: "template" as const, text: value } }
          : entry;
      }),
    };
  };
  const source = isRecord(raw) && Array.isArray(raw["blocks"]) ? raw["blocks"] : [];
  return { ...spec, blocks: spec.blocks.map((item, i) => relax(item, source[i])) };
}

function completeTemplate(spec: Omit<AnswerForm, "template"> & { template?: string | undefined }) {
  const used = new Set(placeholders(spec.template ?? ""));
  const omitted = spec.fields.filter((f) => !used.has(f.id));
  return [spec.template ?? spec.title, ...omitted.map((f) => `${f.label} — {${f.id}}`)].join("\n");
}

function describe(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .flatMap((issue): { path: PropertyKey[]; message: string }[] => {
      if (issue.code !== "invalid_union" || issue.errors.length === 0) return [issue];
      const closest = issue.errors.reduce((best, next) =>
        next.length < best.length ? next : best,
      );
      return closest.map((inner) => ({
        path: [...issue.path, ...inner.path],
        message: inner.message,
      }));
    })
    .slice(0, MAX_PROBLEMS)
    .map((issue) => [issue.path.map(String).join("."), issue.message].filter(Boolean).join(": "))
    .join("; ");
}

export function readWidget(code: string): WidgetResult {
  if (code.length > MAX_SPEC_LENGTH)
    return { error: `the block is longer than ${String(MAX_SPEC_LENGTH)} characters` };
  try {
    const raw = prepare(parseJson(code));
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return { error: describe(parsed.error.issues) };
    const data = readableMetrics(parsed.data, raw);
    if (data.fields.length === 0 && data.blocks.length === 0)
      return { error: "add at least one field or block" };
    const problem = dependencyProblem(data);
    if (problem !== null) return { error: problem };
    if (data.type === "panel") return { spec: data };
    const ids = new Set(data.fields.map((f) => f.id));
    const unknown = placeholders(data.template ?? "").find((key) => !ids.has(key));
    if (unknown !== undefined) return { error: `template: unknown field "${unknown}"` };
    return { spec: { ...data, template: completeTemplate(data) } };
  } catch (error) {
    return {
      error: error instanceof SyntaxError ? `invalid JSON: ${error.message}` : "invalid component",
    };
  }
}
