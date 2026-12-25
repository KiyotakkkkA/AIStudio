import { Fragment, useId } from "react";
import FieldControl from "./FieldControl";
import type { Value } from "./formula";
import type { Edits, WidgetScope } from "./scope";
import type { Field } from "./spec";
import { OPTIONAL_FIELD } from "./widgetCopy";

function sectionTitles(fields: readonly Field[], scope: WidgetScope): Map<string, string> {
  const titles = new Map<string, string>();
  let pending: string | undefined;
  let current: string | undefined;
  for (const field of fields) {
    if (field.section !== undefined && field.section !== current) {
      current = field.section;
      pending = field.section;
    }
    if (pending !== undefined && !scope.hidden(field)) {
      titles.set(field.id, pending);
      pending = undefined;
    }
  }
  return titles;
}

export default function FieldList({
  fields,
  scope,
  edits,
  questions = false,
  disabled = false,
  onChange,
}: {
  readonly fields: readonly Field[];
  readonly scope: WidgetScope;
  readonly edits: Edits;
  readonly questions?: boolean;
  readonly disabled?: boolean;
  readonly onChange: (id: string, value: Value) => void;
}) {
  const prefix = useId();
  const titles = sectionTitles(fields, scope);
  const visible = fields.filter((field) => !scope.hidden(field));
  return visible.map((field, index) => {
    const title = titles.get(field.id);
    const note = field.required || field.derive ? "" : ` (${OPTIONAL_FIELD})`;
    return (
      <Fragment key={field.id}>
        {title !== undefined && (
          <div className="border-t border-line pt-4 font-semibold text-main-50">{title}</div>
        )}
        <FieldControl
          field={field}
          id={prefix + field.id}
          label={
            questions
              ? `${(index + 1).toLocaleString("ru-RU")}. ${field.label}${note}`
              : field.label
          }
          scope={scope}
          draft={edits.get(field.id)}
          segmented={!questions}
          disabled={disabled}
          onChange={(value) => onChange(field.id, value)}
        />
      </Fragment>
    );
  });
}
