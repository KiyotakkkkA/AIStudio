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
const field = { id, label };
const control = z.discriminatedUnion("type", [
  z.strictObject({ ...field, type: z.literal("input"), value: z.string().max(100) }),
  z.strictObject({ ...field, type: z.literal("checkbox"), value: z.boolean() }),
  z
    .strictObject({
      ...field,
      type: z.literal("slider"),
      min: number.int(),
      max: number.int(),
      value: number.int(),
    })
    .refine((c) => c.min < c.max && c.value >= c.min && c.value <= c.max),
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
const operand = z.union([number, id]);
const expression = z.union([operand, z.tuple([operand, z.enum(["+", "-", "*", "/"]), operand])]);
const series = z
  .array(z.strictObject({ label, value: expression, unit: label.optional() }))
  .min(1)
  .max(12);
const bytes = z
  .strictObject({
    type: z.literal("bytes"),
    title: label,
    hex: z.string().regex(/^[\da-fA-F]{2}(?: [\da-fA-F]{2}){0,63}$/u),
    highlights: z
      .array(
        z.strictObject({ index: z.int().nonnegative(), tone: z.enum(["green", "purple"]), label }),
      )
      .max(64)
      .default([]),
  })
  .refine(
    (b) =>
      b.highlights.every((h) => h.index < b.hex.split(" ").length) &&
      new Set(b.highlights.map((h) => h.index)).size === b.highlights.length,
  );
const block = z.discriminatedUnion("type", [
  preset,
  bytes,
  z.strictObject({ type: z.literal("metrics"), items: series }),
  z.strictObject({ type: z.literal("bars"), items: series }),
  z.strictObject({ type: z.literal("trend"), items: series.min(2) }),
  z.strictObject({ type: z.literal("text"), text }),
]);
const panel = z
  .strictObject({
    type: z.literal("panel"),
    title: label,
    controls: z.array(control).max(12).default([]),
    blocks: z.array(block).max(12).default([]),
  })
  .refine((p) => {
    const fields = new Map(p.controls.map((c) => [c.id, c.type]));
    if (fields.size !== p.controls.length || (!fields.size && !p.blocks.length)) return false;
    return p.blocks.every((b) => {
      if (b.type === "text")
        return Array.from(b.text.matchAll(/\{([^{}]+)\}/gu)).every((m) => fields.has(m[1]!));
      if (b.type !== "bars" && b.type !== "metrics" && b.type !== "trend") return true;
      return b.items.every(({ value }) => {
        const args = Array.isArray(value) ? [value[0], value[2]] : [value];
        return args.every(
          (v) => typeof v === "number" || (fields.has(v) && fields.get(v) !== "input"),
        );
      });
    });
  });
const question = { ...field, required: z.boolean().default(true) };
const options = z
  .array(label)
  .min(2)
  .max(16)
  .refine((items) => new Set(items).size === items.length);
const form = z
  .strictObject({
    type: z.literal("form"),
    title: label,
    fields: z
      .array(
        z.discriminatedUnion("type", [
          z.strictObject({
            ...question,
            type: z.enum(["input", "textarea"]),
            placeholder: text.optional(),
          }),
          z.strictObject({ ...question, type: z.enum(["radio", "select", "checkboxes"]), options }),
          z
            .strictObject({
              ...question,
              type: z.literal("slider"),
              min: number.int(),
              max: number.int(),
              value: number.int(),
            })
            .refine((c) => c.min < c.max && c.value >= c.min && c.value <= c.max),
        ]),
      )
      .min(1)
      .max(24),
    template: z.string().trim().min(1).max(2000),
  })
  .refine(({ fields, template }) => {
    const ids = new Set(fields.map((f) => f.id));
    if (ids.size !== fields.length || /[{}]/u.test(template.replace(/\{[a-z][a-z0-9_]*\}/gu, "")))
      return false;
    for (const match of template.matchAll(/\{([^{}]+)\}/gu))
      if (!ids.delete(match[1]!)) return false;
    return ids.size === 0;
  });
export type AnswerForm = z.infer<typeof form>;
export type Answers = ReadonlyMap<string, string | string[]>;
export function formatAnswers(spec: AnswerForm, answers: Answers) {
  const values = new Map<string, string>();
  for (const f of spec.fields) {
    const raw = answers.get(f.id);
    const value =
      f.type === "slider"
        ? Number(raw ?? f.value).toLocaleString("ru-RU")
        : Array.isArray(raw)
          ? raw.join(", ")
          : raw?.trim();
    if (!value && f.required) return null;
    if (value) values.set(f.id, value);
  }
  if (!values.size) return null;
  return spec.template.replace(/\{([^{}]+)\}/gu, (_, key: string) => values.get(key) ?? "—");
}
const schema = z.discriminatedUnion("type", [panel, preset, bytes, form]);
export type Widget = z.infer<typeof schema>;
export type Panel = z.infer<typeof panel>;
export type Values = ReadonlyMap<string, string | number | boolean>;

export function calculate(value: z.infer<typeof expression>, values: Values): number | null {
  const read = (v: string | number) => (typeof v === "number" ? v : Number(values.get(v)));
  if (!Array.isArray(value)) return read(value);
  const a = read(value[0]),
    b = read(value[2]);
  switch (value[1]) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/": {
      const quotient = a / b;
      return Number.isFinite(quotient) ? quotient : null;
    }
  }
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
