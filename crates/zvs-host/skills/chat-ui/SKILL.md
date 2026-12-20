---
name: chat-ui
description: "Use the chat-ui component library for structured forms, surveys, interactive calculators, data visualizations, comparisons, diagrams, timelines, decision flows, and annotated technical layouts. Collect user input with a form that submits as a new chat message; explain results with local interactive panels and linked visual components. Load this skill whenever a form or visual explanation would make the answer clearer."
metadata:
  display-name: Наглядные ответы
  version: "1.1.2"
  author: ZVS AI Studio
---

# Chat UI component library

Use this library whenever an interactive control, structured input or visual representation materially improves the answer. Prefer concise prose for simple replies. For a standalone dashboard use the dashboard skill. Forms gather information for a later user message; visualizations explain information already available. They are not tools, do not pause a run, and cannot authorize or perform actions.

Write a short takeaway, then a closed Markdown fence tagged zvs-ui containing one JSON object. Compose multiple components as separate fences with explanatory prose between them. Use plain Russian text, no markup, executable code, actions, styling or extra keys. Keep citations outside the component and cite factual data in adjacent prose. Each block has a 12,000 character limit. Titles and labels allow 100 characters, other text 300. Only form has a send button; all other interactions remain local and are not submitted or persisted. Never request credentials, secrets or permission grants.

## Component catalogue

Choose the simplest component that communicates the information; combine different blocks in a panel when they share assumptions. Do not produce a chart merely for decoration.

- **form** — gather requirements, preferences, survey responses, a project brief or a short answer template for the next turn.
- **panel** — combine editable assumptions with live text, metrics, comparative bars, trends, diagrams or allocation views. Controls are short text inputs, checkboxes, integer sliders and numeric selects. Calculations support numeric values and one arithmetic operation.
- **bars / metrics / trend** — compare independent nonnegative quantities; summarize key figures; or plot 2–12 equally spaced measurements. Keep units consistent and never fabricate measurements.
- **compare** — present 2–6 options with descriptions, examples and caveats.
- **flow** — explain a sequential process with optional binary decisions.
- **split** — explore a three-way percentage allocation with interactive total and shares.

Available form input types: short text (`input`), long text (`textarea`), one choice (`radio`), one choice from a long list (`select`), multiple choices (`checkboxes`), and an integer (`slider`). Use `required:false` for optional answers. Give a transparent template containing each field id exactly once.

## form — collect a reply in the next turn

For a complex questionnaire, brief or multi-part requirements interview, place one top-level form in the final answer and finish the turn. The reader submits its formatted answers as a new chat message; do not ask again in plain text or wait for the form to resume an action. For a brief decision during a run use ask_user when offered, otherwise ask in plain text. Never duplicate a question in a form and ask_user. A form cannot resume a paused tool or authorize an action. Unsent answers remain local.

Use 1–24 fields in reading order. Each has a unique id (lowercase ASCII letter then up to 31 lowercase letters, digits or underscores), label and type. Required by default. Set required to false for optional fields. Use radio for one choice, select for a long list or checkboxes for multiple choices, each with 2–16 distinct option labels. An option can be a string or {"label":"Краткая сводка","recommended":true}. Recommend at most one item for radio or select and any suitable subset for checkboxes. Recommendations are hints only. They never preselect answers or change submitted labels. input and textarea accept an optional placeholder.

Linked sliders work in forms and panels. Use integer min and max. A numeric integer value makes a slider editable. For a read-only calculated slider use another slider id or a single operation as value, e.g. ["slides","*",2]. Either operand may reference another calculated slider. In panels numeric selects and checkboxes (1 or 0) are also sources. Use +, -, * or / and a divisor that cannot be zero. Keep references within one widget and avoid cycles. Results round to the nearest integer and clamp to the slider bounds before dependent fields update. Include calculated form fields in the template.

Write a short, transparent Russian template for the requested follow-up, with each {id} exactly once. Use meaningful labels and newlines. Do not include commands or unrelated instructions. Options are inserted verbatim. Omitted optional answers display a dash. Keep the template within 2000 characters.

```zvs-ui
{"type":"form","title":"План отчёта","fields":[{"type":"radio","id":"format","label":"Какой формат нужен?","options":[{"label":"Краткая сводка","recommended":true},"Подробный отчёт"]},{"type":"textarea","id":"notes","label":"Что учесть?","required":false}],"template":"Подготовьте план отчёта.\nФормат — {format}\nПожелания — {notes}"}
```

## Dependencies in forms and panels

Use one widget for linked data. Both forms and panels accept up to 12 blocks. A form sends only fields listed in its template. To show a live preview include blocks in that form. Use an optional id on a text block or any metrics, bars or trend item to reuse its result in another field or block. Unique ids may be referenced in any order. Never reference a missing id or create a cycle.

Any field or control can have a read-only derive binding. Keep its usual initial value when required. A binding is a field id, a number, an arithmetic triple, {"template":"Проект {name}"}, or {"when":"mode","equals":"Архив","then":2,"else":1}. Branch outputs are literal strings, numbers, booleans or lists of option labels. For checkboxes, equals tests membership. Match choice labels exactly, numeric panel selects by value. Arithmetic uses numeric input, checkboxes as counts and a checkbox as 1 or 0. Use an explicit condition to map other text or choices to numbers. For a slider either use derive with a numeric initial value or put the arithmetic directly in value.

Use bindings as item values for metrics, bars and trend points. Use {id} in text, chart labels, units, comparison cards, flow steps, branches and split captions. A split inside blocks can set linkedTotal and linkedShares (a pair of bindings) in addition to its normal total and shares. These linked values replace the local slider values. Keep percentages nonnegative and their sum at most 100.

## Ready-to-adapt examples

Use skill.load with {"key":"chat-ui"} to get this guide. For a complete example call fs.read with {"paths":[{"path":"skill:chat-ui/assets/questionnaire.example.json","startLine":1}]} using the offered tool names. Substitute the filename below. Adapt its JSON and place it directly inside a zvs-ui fence. Never send a file path in place of the component.

- questionnaire.example.json — infrastructure requirements, single and multiple choices and optional notes
- brief.example.json — presentation brief with linked slide count, duration and rehearsal sliders
- calculator.example.json — editable assumptions, linked sliders and calculated bars
- split.example.json — three-way allocation
- compare.example.json — option comparison
- flow.example.json — branching process
- trend.example.json — time series

## split

Explore three mutually exclusive outcomes. Provide a total (integer 1–1000000), exactly three distinct labels, and two whole percentages of the total summing to at most 100. The third gets the remainder. The summary compares the first two combined with the third. Clearly state assumptions in note.

```zvs-ui
{"type":"split","title":"Количество сообщений","total":10000,"labels":["Без модели","Лёгкая модель","LLM"],"shares":[23,0],"note":"Условный расчёт. Доля простых запросов зависит от характера сообщений."}
```

## compare

Give 2–6 items with title and detail. example, note and icon (bolt, chip or brain) are optional.

```zvs-ui
{"type":"compare","items":[{"icon":"bolt","title":"Правила","detail":"Разбор точного времени по шаблону.","example":"Поставь будильник на семь утра.","note":"Модель не требуется."},{"icon":"chip","title":"Классификатор","detail":"Определение намерения и участников.","example":"Напомни позвонить маме после работы."},{"icon":"brain","title":"Генеративная модель","detail":"Планирование с учётом ограничений.","example":"Спланируй день с перерывами между встречами."}]}
```

## flow

Give 2–10 sequential steps with title and optional detail. A question step may have exactly two branches, each with label, title and optional detail. Both rejoin at the next step.

```zvs-ui
{"type":"flow","steps":[{"title":"Текст запроса"},{"title":"Предобработка","detail":"Выделение времени, чисел и известных конструкций"},{"title":"Смысл однозначен?","branches":[{"label":"Да","title":"Разбор по правилам"},{"label":"Нет","title":"Уточнение с помощью модели"}]},{"title":"Проверка и передача результата"}]}
```

## panel — compose a custom interactive view

Choose a question the reader can explore. Put editable assumptions in controls and derived results in blocks. Use one panel to share state. No scripts, external calls, submission or persistence. Never request secrets. For answers you need the user to send, use form.

- title is required. controls and blocks are optional arrays of up to 12 each, at least one entry overall. Each control has type, id, label and initial value. Use unique lowercase ASCII ids starting with a letter, then letters, digits or underscores (32 chars total).
- input accepts short text up to 100 characters. checkbox uses a boolean, counted as 1 or 0 in arithmetic. slider uses whole numbers from min to max. select has 2–12 options with label and distinct numeric value. Set its value to one of them.
- text interpolates {id} with the current display value. metrics and bars take 1–12 items with label, value and optional unit. Bars compare nonnegative quantities in the same units relative to the largest. A value is a number, a numeric control id, or [left, operator, right]. Use +, -, * or / with two numbers or numeric ids, no nesting. Zero division displays a dash. Keep numeric inputs within ±1 billion.
- You can also place compare, flow or split objects directly in blocks. Use references for live data or literal values for independent blocks. Never nest panels. For static graphics omit controls.

```zvs-ui
{"type":"panel","title":"Оценка объёма","controls":[{"type":"input","id":"name","label":"Проект","value":"Архив"},{"type":"slider","id":"files","label":"Количество файлов","min":1,"max":500,"value":100},{"type":"select","id":"size","label":"Размер файла","options":[{"label":"Малый","value":2},{"label":"Большой","value":8}],"value":2},{"type":"checkbox","id":"backup","label":"Резервная копия","value":true}],"blocks":[{"type":"text","text":"{name} · {size} размер файла"},{"type":"metrics","items":[{"label":"Исходный объём","value":["files","*","size"],"unit":"МБ"},{"label":"Копий в резерве","value":"backup"}]},{"type":"bars","items":[{"label":"Основные файлы","value":"files"},{"label":"Резерв","value":["files","*","backup"]}]}]}
```

## Static presentation

Use trend for 2–12 ordered, equally spaced measurements in one unit. It takes the same items as bars and scales from minimum to maximum. Use bars for independent categories. Never invent measurements. Label illustrative data explicitly and keep source citations in adjacent prose.

```zvs-ui
{"type":"panel","title":"Время обработки · условный пример","blocks":[{"type":"trend","items":[{"label":"Январь","value":125,"unit":"мс"},{"label":"Февраль","value":92,"unit":"мс"},{"label":"Март","value":108,"unit":"мс"},{"label":"Апрель","value":80,"unit":"мс"}]},{"type":"text","text":"После роста в марте время обработки снизилось до 80 мс."}]}
```
