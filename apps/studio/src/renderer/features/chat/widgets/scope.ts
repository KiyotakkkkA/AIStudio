import {
  displayValue,
  evaluate,
  interpolate,
  isTrue,
  placeholders,
  toNumber,
  type Expr,
  type Scope,
  type Value,
} from "./formula";
import { namedValues, type AnswerForm, type Field, type Widget } from "./spec";

const DAY = 86_400_000;
const LIMITS = { input: 300, textarea: 2000 } as const;

export type Edits = ReadonlyMap<string, Value>;

export interface WidgetScope extends Scope {
  readonly hidden: (field: Field) => boolean;
}

export function textLimit(type: keyof typeof LIMITS): number {
  return LIMITS[type];
}

function choice(field: Extract<Field, { type: "radio" | "select" }>, raw: Value) {
  return (
    field.options.find((o) => o.value === raw) ??
    field.options.find((o) => o.label === String(raw) || String(o.value) === String(raw))
  );
}

export function snap(field: Extract<Field, { type: "slider" }>, value: number): number {
  const stepped = field.min + Math.round((value - field.min) / field.step) * field.step;
  return Math.max(field.min, Math.min(field.max, Number(stepped.toPrecision(12))));
}

function parseNumber(raw: Value): number | null {
  return toNumber(typeof raw === "string" ? raw.replace(/\s/gu, "").replace(",", ".") : raw);
}

function normalize(field: Field, raw: Value | undefined, calculated: boolean): Value | undefined {
  if (raw === undefined) return undefined;
  switch (field.type) {
    case "slider": {
      const value = toNumber(raw);
      return value === null ? undefined : snap(field, value);
    }
    case "number": {
      const value = parseNumber(raw);
      if (value === null) return undefined;
      return !calculated &&
        (value < (field.min ?? -Infinity) ||
          value > (field.max ?? Infinity) ||
          Math.abs(value) > 1e12)
        ? undefined
        : value;
    }
    case "checkbox":
      return typeof raw === "string" ? raw.length > 0 : Boolean(toNumber(raw));
    case "date":
      return typeof raw === "string" && !Number.isNaN(Date.parse(raw)) ? raw : undefined;
    case "radio":
    case "select":
      return choice(field, raw)?.value ?? (field.other ? String(raw) : undefined);
    case "checkboxes": {
      const picked = Array.isArray(raw) ? raw : [String(raw)];
      const labels = field.options.map((o) => o.label);
      const custom = field.other ? picked.filter((p) => !labels.includes(p)).slice(0, 1) : [];
      return [...labels.filter((l) => picked.includes(l)), ...custom];
    }
    default:
      return (typeof raw === "string" ? raw : displayValue(raw)).slice(0, LIMITS[field.type]);
  }
}

function initial(field: Field, panel: boolean): Value | undefined {
  if (field.type === "radio" || field.type === "select") {
    const chosen = field.value === undefined ? undefined : choice(field, field.value)?.value;
    return chosen ?? (panel ? field.options[0]?.value : undefined);
  }
  return field.value;
}

function fieldNumber(field: Field, value: Value | undefined): number | null {
  if (field.type === "date")
    return typeof value === "string" ? Math.round(Date.parse(value) / DAY) : null;
  if (field.type === "checkboxes" && Array.isArray(value)) {
    const prices = field.options.map((o) => (typeof o.value === "number" ? o.value : null));
    if (prices.every((price) => price !== null))
      return field.options.reduce(
        (total, o) => total + (value.includes(o.label) ? Number(o.value) : 0),
        0,
      );
  }
  return toNumber(value);
}

function fieldText(field: Field, value: Value | undefined): string {
  if (value === undefined) return displayValue(undefined);
  if (field.type === "radio" || field.type === "select")
    return choice(field, value)?.label ?? displayValue(value);
  if (field.type === "date")
    return new Date(String(value)).toLocaleDateString("ru-RU", { timeZone: "UTC" });
  return displayValue(value);
}

export function resolve(spec: Widget, edits: Edits): WidgetScope {
  const entries = new Map(
    namedValues(spec).flatMap((entry) => (entry.id === undefined ? [] : [[entry.id, entry]])),
  );
  const cache = new Map<string, Value | undefined>();
  const compute = (id: string): Value | undefined => {
    const entry = entries.get(id);
    if (!entry) return undefined;
    const { field, expr } = entry;
    if (!field) return expr && evaluate(expr, scope);
    if (scope.hidden(field)) return undefined;
    return normalize(
      field,
      expr ? evaluate(expr, scope) : (edits.get(id) ?? initial(field, spec.type === "panel")),
      expr !== undefined,
    );
  };
  const scope: WidgetScope = {
    has: (id) => entries.has(id),
    hidden: (field) => field.showIf !== undefined && !isTrue(field.showIf, scope),
    value: (id) => {
      if (!cache.has(id)) cache.set(id, compute(id));
      return cache.get(id);
    },
    number: (id) => {
      const field = entries.get(id)?.field;
      return field ? fieldNumber(field, scope.value(id)) : toNumber(scope.value(id));
    },
    text: (id) => {
      const field = entries.get(id)?.field;
      return field ? fieldText(field, scope.value(id)) : displayValue(scope.value(id));
    },
  };
  return scope;
}

export function exprText(expr: Expr, scope: Scope): string {
  if (expr.op === "ref") return scope.text(expr.id);
  if (expr.op === "template") return interpolate(expr.text, scope);
  return displayValue(evaluate(expr, scope));
}

function answered(value: Value | undefined): boolean {
  if (value === undefined) return false;
  if (Array.isArray(value)) return value.some((entry) => entry.trim());
  return typeof value !== "string" || value.trim().length > 0;
}

export function unanswered(spec: AnswerForm, scope: WidgetScope): Field[] {
  return spec.fields.filter((f) => f.required && !scope.hidden(f) && !answered(scope.value(f.id)));
}

export function formatAnswers(spec: AnswerForm, scope: WidgetScope): string | null {
  if (unanswered(spec, scope).length > 0) return null;
  const visible = spec.fields.filter((f) => !scope.hidden(f));
  if (!visible.some((f) => answered(scope.value(f.id)))) return null;
  const shown = new Set(visible.map((f) => f.id));
  const trimmed: Scope = { ...scope, text: (id) => scope.text(id).trim() };
  return spec.template
    .split("\n")
    .filter((line) => {
      const ids = placeholders(line);
      return ids.length === 0 || ids.some((id) => shown.has(id));
    })
    .map((line) => interpolate(line, trimmed))
    .join("\n");
}

export function isReplyTo(spec: AnswerForm, reply: string): boolean {
  const optional = new Set(spec.fields.flatMap((f) => (f.showIf ? f.id : [])));
  let at = 0;
  let evidence = 0;
  for (const line of spec.template.split("\n")) {
    const ids = placeholders(line);
    if (ids.some((id) => optional.has(id))) continue;
    const parts = ids.reduce<string[]>(
      (rest, id) => rest.flatMap((part) => part.split(`{${id}}`)),
      [line],
    );
    for (const part of parts.map((piece) => piece.trim()).filter(Boolean)) {
      const found = reply.indexOf(part, at);
      if (found < 0) return false;
      at = found + part.length;
      evidence += part.length;
    }
  }
  return evidence > 2;
}
