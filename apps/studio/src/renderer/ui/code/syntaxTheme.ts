import type { ThemeRegistrationRaw } from "shiki/core";
import type { SyntaxColors } from "../../app/palettes";

type SyntaxRole = keyof SyntaxColors | "punctuation" | "inserted" | "deleted";

const SCOPES: Readonly<Record<SyntaxRole, readonly string[]>> = {
  punctuation: ["punctuation", "meta.brace", "keyword.operator"],
  parameter: [
    "variable.parameter",
    "variable.other.property",
    "variable.other.object.property",
    "meta.object-literal.key",
    "support.type.property-name",
    "entity.name.variable",
    "entity.other.attribute-name",
    "variable.language",
  ],
  constant: [
    "constant",
    "support.constant",
    "variable.other.constant",
    "variable.other.enummember",
    "keyword.other.unit",
  ],
  type: [
    "entity.name.type",
    "entity.name.class",
    "entity.name.namespace",
    "entity.other.inherited-class",
    "support.type",
    "support.class",
    "storage.type.primitive",
    "storage.type.java",
    "storage.type.cs",
  ],
  function: [
    "entity.name.function",
    "support.function",
    "meta.function-call.generic",
    "entity.name.command",
  ],
  keyword: [
    "keyword",
    "storage",
    "keyword.operator.new",
    "keyword.operator.expression",
    "keyword.operator.logical.python",
    "keyword.operator.word",
    "punctuation.definition.template-expression",
    "entity.name.section",
    "markup.heading",
    "punctuation.definition.heading",
  ],
  tag: ["entity.name.tag", "support.class.component", "punctuation.definition.list"],
  string: [
    "string",
    "punctuation.definition.string",
    "constant.other.symbol",
    "markup.inline.raw",
    "markup.underline.link",
  ],
  comment: ["comment", "punctuation.definition.comment"],
  inserted: ["markup.inserted", "punctuation.definition.inserted"],
  deleted: ["markup.deleted", "punctuation.definition.deleted"],
};

const COLORS: Readonly<Record<SyntaxRole, string>> = {
  comment: "var(--zvs-syntax-comment)",
  keyword: "var(--zvs-syntax-keyword)",
  string: "var(--zvs-syntax-string)",
  constant: "var(--zvs-syntax-constant)",
  function: "var(--zvs-syntax-function)",
  parameter: "var(--zvs-syntax-parameter)",
  type: "var(--zvs-syntax-type)",
  tag: "var(--zvs-syntax-tag)",
  punctuation: "var(--zvs-main-300)",
  inserted: "var(--zvs-ok)",
  deleted: "var(--zvs-err)",
};

export const SYNTAX_THEME: ThemeRegistrationRaw = {
  name: "zvs",
  type: "dark",
  colors: {
    "editor.foreground": "var(--zvs-main-100)",
    "editor.background": "var(--zvs-main-900)",
  },
  settings: [
    ...(Object.keys(SCOPES) as SyntaxRole[]).map((role) => ({
      scope: [...SCOPES[role]],
      settings: { foreground: COLORS[role] },
    })),
    { scope: ["comment", "markup.italic"], settings: { fontStyle: "italic" } },
    { scope: ["markup.bold", "markup.heading"], settings: { fontStyle: "bold" } },
  ],
};
