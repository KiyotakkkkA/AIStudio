# Formulas and linked values

A formula is a string over ids, numbers and quoted text. It works in `value` of metrics, bars, share, progress and trend, in `max`, in series `values`, in `derive` and in `showIf`. In a table cell start it with `=`.

## Syntax

- Arithmetic: `+ - * / ^` and parentheses. Division by zero shows a dash.
- Comparison and logic: `= != < <= > >=`, `and`, `or`. Quote text with single quotes: `"plan = 'Архив'"`.
- Functions: `if(condition, then, else)`, `min`, `max`, `sum`, `avg`, `round(x, digits)`, `floor`, `ceil`, `abs`.

## What an id returns

| Source | In a formula | In `{id}` text |
| --- | --- | --- |
| `input`, `textarea` | its text, or a number if numeric | its text |
| `number`, `slider` | number | formatted number |
| `checkbox` | 1 or 0 | Да or Нет |
| `radio`, `select` | option value, comparable by label too | option label |
| `checkboxes` | sum of numeric option values, otherwise the count. `=` tests membership | selected labels |
| `date` | day number, so `end - start` gives days | formatted date |
| `text` block or chart item with an `id` | its result | its result |

## Rules

- Declare every id exactly once per fence. Order does not matter. Cycles and unknown ids are errors.
- `derive` makes a field read-only: `{"type":"slider","id":"cost","label":"Стоимость","min":0,"max":9000,"derive":"hours*rate"}`. A calculated slider rounds to its step and stays within its bounds. For text use `{"template":"Проект {name}"}`.
- `showIf` hides a field or block. A hidden field has no value, is not required, and its line is removed from the form message.
- `split` accepts `linkedTotal` and `linkedShares` (two formulas) in place of its own sliders.

## Example

```zvs-ui
{"type":"panel","title":"Сложный процент","fields":[{"type":"number","id":"amount","label":"Сумма","min":0,"value":100000,"unit":"₽"},{"type":"slider","id":"rate","label":"Ставка","min":1,"max":20,"step":0.5,"value":8,"unit":"%"}],"blocks":[{"type":"trend","labels":["1 год","3 года","5 лет"],"unit":"₽","series":[{"label":"С капитализацией","values":["round(amount*(1+rate/100)^1)","round(amount*(1+rate/100)^3)","round(amount*(1+rate/100)^5)"]},{"label":"Без капитализации","values":["amount*(1+rate/100)","amount*(1+rate*3/100)","amount*(1+rate*5/100)"]}]}]}
```
