---
name: chat-ui
description: "Use interactive forms, surveys, and visual explanations directly in chat when no separate file is needed. Collect requirements and let the user submit answers to the conversation. Build panels with text fields, lists, checkboxes, sliders, and live calculations. Show charts, byte layouts, category breakdowns, side-by-side comparisons, and branching flowcharts."
metadata:
  display-name: Наглядные ответы
  version: "1.1.1"
  author: ZVS AI Studio
---

# Inline chat components

Use a component when the reader benefits from changing assumptions, comparing options or following a decision. Prefer prose for simple answers. For a standalone dashboard use the dashboard skill.

Write a short takeaway, then a closed Markdown fence tagged zvs-ui containing one JSON object. Compose multiple components as separate fences with prose between them. Use plain Russian text, no markup, code, actions, styling or extra keys. Keep citations outside. Each block has a 12,000 character limit. Titles and labels allow 100 characters, other text 300. All examples show real field names. Only form has a send button. All other interactions stay local.

## form — collect a reply in the next turn

For a complex questionnaire, brief or multi-part requirements interview, use one top-level form in the final answer. Finish the turn and wait. Do not call ask for the same questions. A form cannot resume a paused tool or authorize an action. Use ask_user for a short blocking clarification. Never request credentials, secrets or permission grants. Only the reader can submit the answers as a new message. Unsent answers are local.

Use 1–24 fields in reading order. Each has a unique id (lowercase ASCII letter then up to 31 lowercase letters, digits or underscores), label and type. Required by default. Set required to false for optional fields. Use radio for one choice, select for a long list or checkboxes for multiple choices, each with 2–16 distinct plain string options. input and textarea accept an optional placeholder. slider needs integer min, max and initial value.

Write a short, transparent Russian template for the requested follow-up, with each {id} exactly once. Use meaningful labels and newlines. Do not include commands or unrelated instructions. Options are inserted verbatim. Omitted optional answers display a dash. Keep the template within 2000 characters.

```zvs-ui
{"type":"form","title":"План отчёта","fields":[{"type":"radio","id":"format","label":"Какой формат нужен?","options":["Краткая сводка","Подробный отчёт"]},{"type":"textarea","id":"notes","label":"Что учесть?","required":false}],"template":"Подготовьте план отчёта.\nФормат — {format}\nПожелания — {notes}"}
```

## Ready-to-adapt examples

Use skill.load with {"key":"chat-ui"} to get this guide. For a complete example call fs.read with {"paths":[{"path":"skill:chat-ui/assets/questionnaire.example.json","startLine":1}]} using the offered tool names. Substitute the filename below. Adapt its JSON and place it directly inside a zvs-ui fence. Never send a file path in place of the component.

- questionnaire.example.json — infrastructure requirements, single and multiple choices and optional notes
- brief.example.json — presentation brief with free text and a quantity slider
- calculator.example.json — editable assumptions and calculated bars
- split.example.json — three-way allocation
- compare.example.json — option comparison
- flow.example.json — branching process
- trend.example.json — time series
- bytes.example.json — annotated packet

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
- You can also place compare, flow, bytes or split objects directly in blocks. Their data is independent. Never nest panels. For static graphics omit controls.

```zvs-ui
{"type":"panel","title":"Оценка объёма","controls":[{"type":"input","id":"name","label":"Проект","value":"Архив"},{"type":"slider","id":"files","label":"Количество файлов","min":1,"max":500,"value":100},{"type":"select","id":"size","label":"Размер файла","options":[{"label":"Малый","value":2},{"label":"Большой","value":8}],"value":2},{"type":"checkbox","id":"backup","label":"Резервная копия","value":true}],"blocks":[{"type":"text","text":"{name} · {size} размер файла"},{"type":"metrics","items":[{"label":"Исходный объём","value":["files","*","size"],"unit":"МБ"},{"label":"Копий в резерве","value":"backup"}]},{"type":"bars","items":[{"label":"Основные файлы","value":"files"},{"label":"Резерв","value":["files","*","backup"]}]}]}
```

## Static presentation

Use trend for 2–12 ordered, equally spaced measurements in one unit. It takes the same items as bars and scales from minimum to maximum. Use bars for independent categories. Never invent measurements. Label illustrative data explicitly and keep source citations in adjacent prose.

```zvs-ui
{"type":"panel","title":"Время обработки · условный пример","blocks":[{"type":"trend","items":[{"label":"Январь","value":125,"unit":"мс"},{"label":"Февраль","value":92,"unit":"мс"},{"label":"Март","value":108,"unit":"мс"},{"label":"Апрель","value":80,"unit":"мс"}]},{"type":"text","text":"После роста в марте время обработки снизилось до 80 мс."}]}
```

## bytes — packet or memory layout

Supply 1–64 two-digit hex bytes separated by single spaces. Binary digits and totals are computed automatically. Optional highlights use unique zero-based positions with a short description and green or purple tone.

```zvs-ui
{"type":"bytes","title":"Фрагмент пакета AIL","hex":"A0 01 10 42 D1 11 B1 56 01 D1 01 E0 C2 73 FF 00","highlights":[{"index":2,"tone":"purple","label":"Тип поля"},{"index":5,"tone":"purple","label":"Тип поля"},{"index":6,"tone":"green","label":"Значение"},{"index":12,"tone":"green","label":"Значение"}]}
```
