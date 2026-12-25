export type Value = string | number | boolean | string[];

const OPERATORS: Readonly<Record<string, number>> = {
  "||": 1,
  or: 1,
  "&&": 2,
  and: 2,
  "=": 3,
  "==": 3,
  "!=": 3,
  "<": 3,
  "<=": 3,
  ">": 3,
  ">=": 3,
  "+": 4,
  "-": 4,
  "*": 5,
  "/": 5,
  "^": 7,
};
const NEGATION = 6;
const MAX_DEPTH = 24;

const FUNCTIONS: Readonly<Record<string, readonly [number, number]>> = {
  if: [3, 3],
  min: [1, 16],
  max: [1, 16],
  sum: [1, 16],
  avg: [1, 16],
  round: [1, 2],
  floor: [1, 1],
  ceil: [1, 1],
  abs: [1, 1],
};

export type Expr =
  | { readonly op: "value"; readonly value: Value }
  | { readonly op: "ref"; readonly id: string }
  | { readonly op: "template"; readonly text: string }
  | { readonly op: "call"; readonly name: string; readonly args: readonly Expr[] };

export interface Scope {
  readonly has: (id: string) => boolean;
  readonly value: (id: string) => Value | undefined;
  readonly number: (id: string) => number | null;
  readonly text: (id: string) => string;
}

export class FormulaError extends Error {}

const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?)|([a-zA-Z][a-zA-Z0-9_]*)|'([^']*)'|"([^"]*)"|(<=|>=|==|!=|&&|\|\||[-+*/^(),<>=]))/uy;

type Token =
  | { readonly kind: "literal"; readonly value: string | number }
  | { readonly kind: "name" | "mark"; readonly value: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const text = source.trimEnd();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new FormulaError(`unexpected "${text.slice(start, start + 12).trim()}"`);
    const [, number, name, single, double, mark] = match;
    if (number !== undefined) tokens.push({ kind: "literal", value: Number(number) });
    else if (name === "or" || name === "and") tokens.push({ kind: "mark", value: name });
    else if (name !== undefined) tokens.push({ kind: "name", value: name });
    else if (mark !== undefined) tokens.push({ kind: "mark", value: mark });
    else tokens.push({ kind: "literal", value: single ?? double ?? "" });
  }
  return tokens;
}

export function call(name: string, args: readonly Expr[]): Expr {
  return { op: "call", name, args };
}

export function constant(value: Value): Expr {
  return { op: "value", value };
}

export function isOperator(name: unknown): name is string {
  return typeof name === "string" && Object.hasOwn(OPERATORS, name);
}

export function parseFormula(source: string): Expr {
  const tokens = tokenize(source);
  let at = 0;
  const isMark = (value: string) => tokens[at]?.kind === "mark" && tokens[at]?.value === value;
  const expect = (value: string) => {
    if (!isMark(value)) throw new FormulaError(`expected "${value}"`);
    at += 1;
  };

  function args(name: string, depth: number): Expr {
    const limits = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
    if (!limits) throw new FormulaError(`unknown function "${name}"`);
    expect("(");
    const list = [binary(1, depth)];
    while (isMark(",")) {
      at += 1;
      list.push(binary(1, depth));
    }
    expect(")");
    if (list.length < limits[0] || list.length > limits[1])
      throw new FormulaError(`wrong number of arguments for "${name}"`);
    return call(name, list);
  }

  function operand(depth: number): Expr {
    if (depth > MAX_DEPTH) throw new FormulaError("the formula is nested too deeply");
    const token = tokens[at];
    if (!token) throw new FormulaError("the formula is incomplete");
    at += 1;
    if (token.kind === "literal") return constant(token.value);
    if (token.kind === "name") {
      if (isMark("(")) return args(token.value, depth + 1);
      if (token.value === "true" || token.value === "false")
        return constant(token.value === "true");
      return { op: "ref", id: token.value };
    }
    if (token.value === "-") return call("-", [constant(0), binary(NEGATION, depth + 1)]);
    if (token.value !== "(") throw new FormulaError(`unexpected "${token.value}"`);
    const inner = binary(1, depth + 1);
    expect(")");
    return inner;
  }

  function binary(floor: number, depth: number): Expr {
    let left = operand(depth);
    for (;;) {
      const token = tokens[at];
      const rank = token?.kind === "mark" ? OPERATORS[token.value] : undefined;
      if (token === undefined || rank === undefined || rank < floor) return left;
      at += 1;
      left = call(String(token.value), [
        left,
        binary(token.value === "^" ? rank : rank + 1, depth + 1),
      ]);
    }
  }

  const result = binary(1, 0);
  if (at < tokens.length) throw new FormulaError(`unexpected "${String(tokens[at]?.value)}"`);
  return result;
}

const PLACEHOLDER = /\{([a-zA-Z][a-zA-Z0-9_]*)\}/gu;

export function placeholders(text: string): string[] {
  return Array.from(text.matchAll(PLACEHOLDER), (match) => match[1]!);
}

export function interpolate(text: string, scope: Scope): string {
  return text.replace(PLACEHOLDER, (match, id: string) => (scope.has(id) ? scope.text(id) : match));
}

export function references(expr: Expr): string[] {
  if (expr.op === "ref") return [expr.id];
  return expr.op === "call" ? expr.args.flatMap(references) : [];
}

export function displayValue(value: Value | undefined): string {
  if (Array.isArray(value)) return value.filter((item) => item.trim()).join(", ") || "—";
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  if (typeof value === "number") return value.toLocaleString("ru-RU");
  return value === undefined || !value.trim() ? "—" : value;
}

export function toNumber(value: Value | undefined): number | null {
  if (value === undefined || (typeof value === "string" && !value.trim())) return null;
  const result = Array.isArray(value) ? value.filter((item) => item.trim()).length : Number(value);
  return Number.isFinite(result) ? result : null;
}

function truthy(value: Value | undefined): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

export function isTrue(expr: Expr, scope: Scope): boolean {
  return truthy(evaluate(expr, scope));
}

export function numeric(expr: Expr, scope: Scope): number | null {
  return expr.op === "ref" ? scope.number(expr.id) : toNumber(evaluate(expr, scope));
}

function equal(left: Expr, right: Expr, scope: Scope): boolean {
  const a = evaluate(left, scope);
  const b = evaluate(right, scope);
  if (a === undefined || b === undefined) return false;
  if (Array.isArray(a)) return a.includes(String(b));
  if (a === b || (left.op === "ref" && scope.text(left.id) === String(b))) return true;
  const x = toNumber(a);
  return x !== null && x === toNumber(b);
}

function arithmetic(name: string, args: readonly number[]): number | boolean {
  const [a = 0, b = 0] = args;
  switch (name) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return a / b;
    case "^":
      return a ** b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "min":
      return Math.min(...args);
    case "max":
      return Math.max(...args);
    case "sum":
      return args.reduce((total, item) => total + item, 0);
    case "avg":
      return args.reduce((total, item) => total + item, 0) / args.length;
    case "floor":
      return Math.floor(a);
    case "ceil":
      return Math.ceil(a);
    case "abs":
      return Math.abs(a);
    case "round": {
      const scale = 10 ** Math.max(0, Math.min(6, Math.round(b)));
      return Math.round(a * scale) / scale;
    }
    default:
      return Number.NaN;
  }
}

export function evaluate(expr: Expr, scope: Scope): Value | undefined {
  if (expr.op === "value") return expr.value;
  if (expr.op === "ref") return scope.value(expr.id);
  if (expr.op === "template") return interpolate(expr.text, scope).slice(0, 2000);
  const [first, second, third] = expr.args;
  if (!first) return undefined;
  if (expr.name === "if")
    return second && third ? evaluate(isTrue(first, scope) ? second : third, scope) : undefined;
  if (second) {
    if (expr.name === "||" || expr.name === "or")
      return isTrue(first, scope) || isTrue(second, scope);
    if (expr.name === "&&" || expr.name === "and")
      return isTrue(first, scope) && isTrue(second, scope);
    if (expr.name === "=" || expr.name === "==") return equal(first, second, scope);
    if (expr.name === "!=") return !equal(first, second, scope);
  }
  const args: number[] = [];
  for (const arg of expr.args) {
    const value = numeric(arg, scope);
    if (value === null) return undefined;
    args.push(value);
  }
  const result = arithmetic(expr.name, args);
  return typeof result === "boolean" || Number.isFinite(result) ? result : undefined;
}
