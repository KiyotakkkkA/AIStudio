---
name: chat-ui
description: "Use the chat-ui component library for structured forms, surveys, interactive calculators, charts, tables, comparisons, flow diagrams, timelines, checklists and quizzes. Collect user input with a form that submits as a new chat message; explain results with local interactive panels. Load this skill whenever a form or visual explanation would make the answer clearer."
metadata:
  display-name: Agentic Chat UI
  version: "2.0.0"
  author: ZVS AI Studio
---

# Chat UI component library

Write a short takeaway, then a closed Markdown fence tagged `zvs-ui` with one JSON object. Use a component only when it is clearer than prose. For a standalone dashboard use the dashboard skill.

- All visible text is plain Russian without markup. Put citations in adjacent prose. Never invent measurements. Label illustrative data as such.
- Components are inert: no scripts, links or actions. They do not pause a run or grant permission. Never request credentials or secrets.
- Only a form sends anything. All other interaction stays local and is not saved.
- Limits: 20,000 characters per fence, 160 per label, 1000 per text. Unknown keys are ignored.
- If the user reports a component error, resend the whole corrected fence.

## Choose a component

| Need                                                       | Use                                  |
| ---------------------------------------------------------- | ------------------------------------ |
| Several answers from the user                              | `form`                               |
| What-if calculation, linked values, several blocks         | `panel`                              |
| Key figures                                                | `metrics`                            |
| Categories, change over time, parts of a whole, completion | `bars`, `trend`, `share`, `progress` |
| Rows and columns with sorting or formulas                  | `table`                              |
| Options with trade-offs                                    | `compare`                            |
| Process with decisions, events in time                     | `flow`, `timeline`                   |
| Local to-do list, knowledge check, important remark        | `checklist`, `quiz`, `callout`       |
| Alternative views                                          | `tabs`                               |

## Blocks

A block works alone in a fence or inside `blocks` of a panel or form (up to 16). Each accepts an optional `title` and `showIf`. `?` marks optional keys.

- `text`: `text`
- `metrics`: `items` [{`label`, `value`, `unit`?, `note`?}]. A value is a number, a formula or plain text.
- `bars`, `share`: `items` [{`label`, `value`, `unit`?}]. Same unit throughout. Bars accept negatives.
- `progress`: `items` [{`label`, `value`, `max`? (100), `unit`?}]
- `trend`: `items` as in bars, or `labels` with 1–4 `series` [{`label`, `values`}] and `unit`?. Points are equally spaced, 2–24.
- `table`: `columns` (2–8 labels), `rows` (arrays of cells), `total`? (a row). A cell is text, a number, null or a formula such as `"=price*2"`.
- `compare`: `items` [{`title`, `detail`?, `pros`?, `cons`?, `example`?, `note`?, `icon`?, `recommended`?}]
- `flow`: `steps` [{`title`, `detail`?, `branches`? (2–4 of {`label`, `title`, `detail`?})}]. Branches rejoin at the next step.
- `timeline`: `items` [{`title`, `time`?, `detail`?, `status`? (done, active, planned)}]
- `checklist`: `items` (labels or {`label`, `detail`?, `checked`?})
- `quiz`: `question`, `options`, `answer` (the exact option), `explanation`?
- `callout`: `tone` (info, warning, error), `text`
- `split`: adjustable three-way allocation. `title`, `total`, `labels` (3), `shares` (first two percentages), `note`?
- `tabs`: `tabs` [{`label`, `blocks`}]. Tabs do not nest.

Icons: alert, bolt, book, brain, chart, check, chip, clock, cloud, code, database, document, folder, globe, key, lock, mail, money, phone, server, settings, shield, star, users.

```zvs-ui
{"type":"compare","items":[{"icon":"bolt","title":"Правила","detail":"Разбор по шаблону","pros":["Мгновенный результат"],"cons":["Только известные формулировки"]},{"icon":"brain","title":"Модель","detail":"Анализ смысла","pros":["Произвольный текст"],"cons":["Расход токенов"],"recommended":true}]}
```

## Fields

Forms and panels share the same `fields`: {`type`, `id`, `label`, `hint`?, `value`?, `section`?, `showIf`?}. An id is a latin letter, then letters, digits or `_`.

- `input`, `textarea`: `placeholder`?
- `number`: `min`?, `max`?, `unit`?
- `slider`: `min`, `max`, `step`?, `unit`?
- `date`: value as YYYY-MM-DD
- `checkbox`: yes or no
- `radio`, `select` (long lists), `checkboxes`: `options` as labels or {`label`, `value`? (number for formulas), `detail`?, `recommended`?}. `other`: true allows a custom answer.

## form

Use one form for a brief, survey or multi-part requirements, then finish the turn. Answers arrive as a new user message. For a brief decision use ask_user if offered. Never ask the same thing twice.

Up to 24 fields. Fields are required unless `required` is false. Set `value` only when the user already gave the answer. Mark suggestions with `recommended`, which does not preselect them. `section` starts a titled group. `template` is the Russian message to send, with `{id}` for each answer. Omitted fields are appended to it, and without a template the labels are used.

```zvs-ui
{"type":"form","title":"План отчёта","fields":[{"type":"radio","id":"format","label":"Какой формат нужен?","options":[{"label":"Краткая сводка","recommended":true},"Подробный отчёт"]},{"type":"textarea","id":"notes","label":"Что учесть?","required":false}],"template":"Подготовьте план отчёта.\nФормат — {format}\nПожелания — {notes}"}
```

## panel

Put assumptions in `fields` and results in `blocks`. A formula is a string over ids: `"files*size/1024"`. Insert a value into any text with `{id}`.

```zvs-ui
{"type":"panel","title":"Оценка объёма","fields":[{"type":"slider","id":"files","label":"Количество файлов","min":1,"max":500,"value":100},{"type":"select","id":"size","label":"Размер файла","options":[{"label":"Малый","value":2},{"label":"Большой","value":8}]},{"type":"checkbox","id":"backup","label":"Резервная копия","value":true}],"blocks":[{"type":"metrics","items":[{"id":"total","label":"Всего","value":"files*size*(1+backup)","unit":"МБ"}]},{"type":"callout","tone":"warning","showIf":"total>1000","text":"Объём {total} МБ превышает лимит."}]}
```

For calculated fields, conditions, functions and chained values read `skill:chat-ui/references/formulas.md`. Complete examples are in `skill:chat-ui/assets/`: `questionnaire.example.json` (conditional form), `brief.example.json` (form with calculated fields), `calculator.example.json` (panel with tabs, a table and a trend).
