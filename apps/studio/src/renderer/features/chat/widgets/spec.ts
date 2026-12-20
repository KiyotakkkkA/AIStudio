import { z } from "zod";

const label = z.string().trim().min(1).max(100);
const text = z.string().trim().min(1).max(300);
const node = z.strictObject({ title: label, detail: text.optional() });
const share = z.int().min(0).max(100);
const preset = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("split"),
    title: label,
    total: z.int().min(1).max(1_000_000),
    labels: z.tuple([label, label, label]).refine((labels) => new Set(labels).size === 3),
    shares: z.tuple([share, share]).refine(([a, b]) => a + b <= 100),
    note: text,
  }),
  z.strictObject({
    type: z.literal("compare"),
    items: z
      .array(
        z.strictObject({
          title: label,
          icon: z.enum(["bolt", "chip", "brain"]).optional(),
          detail: text,
          example: text.optional(),
          note: text.optional(),
        }),
      )
      .min(2)
      .max(6),
  }),
  z.strictObject({
    type: z.literal("flow"),
    steps: z
      .array(
        node.extend({
          branches: z.array(node.extend({ label })).length(2).optional(),
        }),
      )
      .min(2)
      .max(10),
  }),
]);

const id = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u);
const number = z.number().min(-1e9).max(1e9);

const operand = z.union([number, id]);
const expression = z.union([operand, z.tuple([operand, z.enum(["+", "-", "*", "/"]), operand])]);
const literal = z.union([text, number, z.boolean(), z.array(label).max(16)]);
const binding = z.union([
  expression,
  z.strictObject({ template: text }),
  z.strictObject({
    when: id,
    equals: z.union([label, number, z.boolean()]),
    then: literal,
    else: literal,
  }),
]);
const field = { id, label, derive: binding.optional() };
const slider = z
  .strictObject({
    ...field,
    type: z.literal("slider"),
    min: number.int(),
    max: number.int(),
    value: expression,
  })
  .refine(
    (c) =>
      c.min < c.max &&
      (c.derive === undefined || typeof c.value === "number") &&
      (typeof c.value !== "number" ||
        (Number.isInteger(c.value) && c.value >= c.min && c.value <= c.max)),
  );

const control = z.discriminatedUnion("type", [
  z.strictObject({ ...field, type: z.literal("input"), value: z.string().max(100) }),
  z.strictObject({ ...field, type: z.literal("checkbox"), value: z.boolean() }),
  slider,
  z
    .strictObject({
      ...field,
      type: z.literal("select"),
      options: z
        .array(z.strictObject({ label, value: number }))
        .min(2)
        .max(12),
      value: number,
    })
    .refine(
      (c) =>
        c.options.some((o) => o.value === c.value) &&
        new Set(c.options.map((o) => o.value)).size === c.options.length,
    ),
]);
const series = z
  .array(z.strictObject({ id: id.optional(), label, value: binding, unit: label.optional() }))
  .min(1)
  .max(12);
const block = z.discriminatedUnion("type", [
  preset.options[0].extend({
    linkedTotal: binding.optional(),
    linkedShares: z.tuple([binding, binding]).optional(),
  }),
  preset.options[1],
  preset.options[2],
  z.strictObject({ type: z.literal("metrics"), items: series }),
  z.strictObject({ type: z.literal("bars"), items: series }),
  z.strictObject({ type: z.literal("trend"), items: series.min(2) }),
  z.strictObject({ type: z.literal("text"), id: id.optional(), text }),
]);
const panel = z
  .strictObject({
    type: z.literal("panel"),
    title: label,
    controls: z.array(control).max(12).default([]),
    blocks: z.array(block).max(12).default([]),
  })
  .refine(
    (p): boolean =>
      (p.controls.length > 0 || p.blocks.length > 0) &&
      dependencyOrder(p.controls, p.blocks) !== null,
  );
const question = { ...field, required: z.boolean().default(true) };
const options = z
  .array(
    z.union([
      label.transform((label) => ({ label, recommended: false })),
      z.strictObject({ label, recommended: z.boolean().default(false) }),
    ]),
  )
  .min(2)
  .max(16)
  .refine((items) => new Set(items.map((o) => o.label)).size === items.length);
const form = z
  .strictObject({
    type: z.literal("form"),
    title: label,
    blocks: z.array(block).max(12).default([]),
    fields: z
      .array(
        z.discriminatedUnion("type", [
          z.strictObject({
            ...question,
            type: z.enum(["input", "textarea"]),
            placeholder: text.optional(),
          }),
          z
            .strictObject({ ...question, type: z.enum(["radio", "select", "checkboxes"]), options })
            .refine(
              (f) => f.type === "checkboxes" || f.options.filter((o) => o.recommended).length <= 1,
            ),
          slider.safeExtend({ required: question.required }),
        ]),
      )
      .min(1)
      .max(24),
    template: z.string().trim().min(1).max(2000),
  })
  .refine(({ fields, template, blocks }): boolean => {
    const ids = new Set(fields.map((f) => f.id));
    if (!dependencyOrder(fields, blocks)) return false;
    if (ids.size !== fields.length || /[{}]/u.test(template.replace(/\{[a-z][a-z0-9_]*\}/gu, "")))
      return false;
    for (const match of template.matchAll(/\{([^{}]+)\}/gu))
      if (!ids.delete(match[1]!)) return false;
    return ids.size === 0;
  });
export type AnswerForm = z.infer<typeof form>;
export type Answers = ReadonlyMap<string, string | string[]>;
const schema = z.discriminatedUnion("type", [panel, preset, form]);
export type Widget = z.infer<typeof schema>;
export type Panel = z.infer<typeof panel>;
type Field = Panel["controls"][number] | AnswerForm["fields"][number];
type Binding = z.infer<typeof binding>;
type Value = z.infer<typeof literal>;
export type Values = ReadonlyMap<string, Value>;

export function formula(f: Field) {
  return f.type === "slider" && typeof f.value !== "number" ? f.value : f.derive;
}

const placeholders = (s: string) => Array.from(s.matchAll(/\{([a-z][a-z0-9_]*)\}/gu), (m) => m[1]!);

function references(expr: Binding) {
  if (Array.isArray(expr)) return [expr[0], expr[2]].filter((v) => typeof v === "string");
  if (typeof expr === "object") return "when" in expr ? [expr.when] : placeholders(expr.template);
  return typeof expr === "string" ? [expr] : [];
}

interface Entry {
  id?: string | undefined;
  field?: Field;
  expr: Binding | undefined;
}

// A single graph includes both controls and named display values. Anonymous outputs
// participate in reference checks but cannot themselves be referenced.
function dependencyOrder(fields: readonly Field[], blocks: Panel["blocks"]): Set<Entry> | null {
  const entries: Entry[] = fields.map((field) => ({ id: field.id, field, expr: formula(field) }));
  const captions: string[] = [];
  for (const b of blocks) {
    if (b.type === "text") entries.push({ id: b.id, expr: { template: b.text } });
    if (b.type === "metrics" || b.type === "bars" || b.type === "trend") {
      for (const item of b.items) {
        entries.push({ id: item.id, expr: item.value });
        captions.push(item.label, item.unit ?? "");
      }
    }
    if (b.type === "split") {
      captions.push(b.title, b.note, ...b.labels);
      entries.push({ expr: b.linkedTotal });
      for (const expr of b.linkedShares ?? []) entries.push({ expr });
    }
    if (b.type === "compare") {
      for (const item of b.items)
        captions.push(item.title, item.detail, item.example ?? "", item.note ?? "");
    }
    if (b.type === "flow") {
      for (const step of b.steps) {
        captions.push(step.title, step.detail ?? "");
        for (const branch of step.branches ?? [])
          captions.push(branch.label, branch.title, branch.detail ?? "");
      }
    }
  }
  const byId = new Map<string, Entry>();
  for (const entry of entries) {
    if (!entry.id) continue;
    if (byId.has(entry.id)) return null;
    byId.set(entry.id, entry);
  }
  const ordered = new Set<Entry>();
  if (captions.some((s) => placeholders(s).some((key) => !byId.has(key)))) return null;
  const visiting = new Set<Entry>();
  function visit(entry: Entry | undefined): boolean {
    if (!entry || visiting.has(entry)) return false;
    if (ordered.has(entry)) return true;
    visiting.add(entry);
    if (entry.expr !== undefined && !references(entry.expr).every((key) => visit(byId.get(key))))
      return false;
    visiting.delete(entry);
    ordered.add(entry);
    return true;
  }
  return entries.every(visit) ? ordered : null;
}

export function displayValue(value: Value | undefined) {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  if (typeof value === "number") return value.toLocaleString("ru-RU");
  return value ?? "—";
}

export function interpolate(text: string, values: Values, controls: Panel["controls"] = []) {
  return text.replace(/\{([a-z][a-z0-9_]*)\}/gu, (_, key: string) => {
    const value = values.get(key);
    const field = controls.find((c) => c.id === key);
    if (field?.type === "select") return field.options.find((o) => o.value === value)?.label ?? "—";
    return displayValue(value);
  });
}

function numeric(value: Value | undefined) {
  if (value === undefined || (typeof value === "string" && !value.trim())) return null;
  const n = Array.isArray(value) ? value.length : Number(value);
  return Number.isFinite(n) ? n : null;
}

function evaluate(
  expr: Binding,
  values: Values,
  controls: Panel["controls"] = [],
): Value | undefined {
  if (typeof expr === "number") return expr;
  if (typeof expr === "string") return values.get(expr);
  if (!Array.isArray(expr)) {
    if ("template" in expr) return interpolate(expr.template, values, controls).slice(0, 2000);
    const v = values.get(expr.when);
    const matches = Array.isArray(v) ? v.includes(String(expr.equals)) : v === expr.equals;
    return matches ? expr.then : expr.else;
  }
  const read = (v: string | number) => (typeof v === "number" ? v : numeric(values.get(v)));
  const a = read(expr[0]),
    b = read(expr[2]);
  if (a === null || b === null) return undefined;
  const result =
    expr[1] === "+" ? a + b : expr[1] === "-" ? a - b : expr[1] === "*" ? a * b : a / b;
  return Number.isFinite(result) ? result : undefined;
}

export function calculate(expr: Binding, values: Values) {
  return numeric(evaluate(expr, values));
}

export function seriesValue(
  item: { id?: string | undefined; value: Binding },
  values: Values,
  controls: Panel["controls"],
) {
  const raw = item.id === undefined ? evaluate(item.value, values, controls) : values.get(item.id);
  return { result: numeric(raw), text: typeof raw === "string" ? raw : undefined };
}

function normalize(f: Field, raw: Value | undefined): Value | undefined {
  if (raw === undefined) return undefined;
  if (f.type === "slider") {
    const n = numeric(raw);
    return n === null ? undefined : Math.max(f.min, Math.min(f.max, Math.round(n)));
  }
  if (f.type === "checkbox") return typeof raw === "boolean" ? raw : Boolean(numeric(raw));
  if (f.type === "select" && "value" in f)
    return f.options.find((o) => o.value === numeric(raw))?.value;
  if ("options" in f) {
    const labels = f.options.map((o) => o.label);
    if (f.type === "checkboxes") {
      const selected = Array.isArray(raw) ? raw : [String(raw)];
      return labels.filter((label) => selected.includes(label));
    }
    return labels.find((label) => label === String(raw));
  }
  return displayValue(raw).slice(0, f.type === "textarea" ? 2000 : "value" in f ? 100 : 300);
}

export function resolveValues(spec: Panel | AnswerForm, edits: Values) {
  const controls = spec.type === "panel" ? spec.controls : [];
  const order = dependencyOrder(spec.type === "panel" ? controls : spec.fields, spec.blocks);
  const values = new Map<string, Value>();
  for (const { id, field, expr } of order ?? []) {
    if (!id) continue;
    let raw = expr === undefined ? edits.get(id) : evaluate(expr, values, controls);
    if (
      field &&
      expr === undefined &&
      raw === undefined &&
      "value" in field &&
      !Array.isArray(field.value)
    )
      raw = field.value;
    const value = field ? normalize(field, raw) : raw;
    if (value !== undefined) values.set(id, value);
  }
  return values;
}

export function formatAnswers(spec: AnswerForm, resolved: Values) {
  const values = new Map<string, Value>();
  for (const f of spec.fields) {
    const v = resolved.get(f.id);
    if (v === undefined || !displayValue(v).trim()) {
      if (f.required) return null;
    } else values.set(f.id, typeof v === "string" ? v.trim() : v);
  }
  return values.size ? interpolate(spec.template, values) : null;
}

export function parseWidget(code: string): Widget | null {
  if (code.length > 12_000) return null;
  try {
    const data: unknown = JSON.parse(code);
    return schema.safeParse(data).data ?? null;
  } catch {
    return null;
  }
}

// Round cumulative boundaries so even indivisible totals are conserved.
export function splitCounts(total: number, [a, b]: [number, number]): [number, number, number] {
  const first = Math.round((total * a) / 100);
  const combined = Math.round((total * (a + b)) / 100);
  return [first, combined - first, total - combined];
}
