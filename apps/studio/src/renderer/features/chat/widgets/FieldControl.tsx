import type { ReactNode } from "react";
import { InputCheckBox, InputRadio } from "@kiyotakkkka/zvs-uikit-lib";
import Chip from "../../../ui/atoms/Chip";
import SegmentedControl from "../../../ui/atoms/SegmentedControl";
import SelectInput from "../../../ui/atoms/SelectInput";
import Slider from "../../../ui/atoms/Slider";
import TextArea from "../../../ui/atoms/TextArea";
import TextInput from "../../../ui/atoms/TextInput";
import { OTHER_OPTION, OTHER_PLACEHOLDER, RECOMMENDED } from "../questionCopy";
import type { Value } from "./formula";
import { textLimit, type WidgetScope } from "./scope";
import type { Field } from "./spec";
import { CHOOSE_OPTION, rangeHint } from "./widgetCopy";

const SEGMENT_OPTIONS = 4;
const SEGMENT_LETTERS = 40;
const SEARCHABLE_FROM = 9;
const LABEL = "text-ui font-medium text-main-100";
const HINT = "text-caption text-main-400";

type ChoiceField = Extract<Field, { type: "radio" | "select" | "checkboxes" }>;

function OptionLabel({ option }: { readonly option: ChoiceField["options"][number] }) {
  return (
    <span className="inline-flex min-w-0 flex-col">
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {option.label}
        {option.recommended && <Chip tone="accent">{RECOMMENDED}</Chip>}
      </span>
      {option.detail && <span className={HINT}>{option.detail}</span>}
    </span>
  );
}

function OtherInput({
  value,
  disabled,
  onChange,
}: {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}) {
  return (
    <TextInput
      aria-label={OTHER_PLACEHOLDER}
      placeholder={OTHER_PLACEHOLDER}
      autoComplete="off"
      maxLength={textLimit("input")}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

function RadioOptions({
  field,
  name,
  value,
  disabled,
  onChange,
}: {
  readonly field: Extract<Field, { type: "radio" | "select" }>;
  readonly name: string;
  readonly value: Value | undefined;
  readonly disabled: boolean;
  readonly onChange: (value: Value) => void;
}) {
  const custom = value !== undefined && !field.options.some((option) => option.value === value);
  return (
    <>
      {field.options.map((option) => (
        <InputRadio
          key={option.label}
          name={name}
          disabled={disabled}
          checked={value === option.value}
          onChange={(checked) => {
            if (checked) onChange(option.value);
          }}
        >
          <OptionLabel option={option} />
        </InputRadio>
      ))}
      {field.other && (
        <InputRadio
          name={name}
          disabled={disabled}
          checked={custom}
          onChange={(checked) => {
            if (checked) onChange("");
          }}
        >
          {OTHER_OPTION}
        </InputRadio>
      )}
      {custom && <OtherInput value={String(value)} disabled={disabled} onChange={onChange} />}
    </>
  );
}

function CheckboxOptions({
  field,
  value,
  disabled,
  onChange,
}: {
  readonly field: Extract<Field, { type: "checkboxes" }>;
  readonly value: Value | undefined;
  readonly disabled: boolean;
  readonly onChange: (value: Value) => void;
}) {
  const picked = Array.isArray(value) ? value : [];
  const labels = field.options.map((option) => option.label);
  const custom = picked.find((entry) => !labels.includes(entry));
  const known = picked.filter((entry) => labels.includes(entry));
  const others = custom === undefined ? [] : [custom];
  return (
    <>
      {field.options.map((option) => (
        <InputCheckBox
          key={option.label}
          disabled={disabled}
          checked={picked.includes(option.label)}
          onChange={(checked) =>
            onChange([
              ...labels.filter((l) => (l === option.label ? checked : known.includes(l))),
              ...others,
            ])
          }
        >
          <OptionLabel option={option} />
        </InputCheckBox>
      ))}
      {field.other && (
        <InputCheckBox
          disabled={disabled}
          checked={custom !== undefined}
          onChange={(checked) => onChange(checked ? [...known, ""] : known)}
        >
          {OTHER_OPTION}
        </InputCheckBox>
      )}
      {custom !== undefined && (
        <OtherInput
          value={custom}
          disabled={disabled}
          onChange={(next) => onChange([...known, next])}
        />
      )}
    </>
  );
}

function Labelled({
  id,
  label,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label className={LABEL} htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Group({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className={`mb-2 ${LABEL}`}>{label}</legend>
      {children}
    </fieldset>
  );
}

function compact(field: ChoiceField): boolean {
  return (
    field.options.length <= SEGMENT_OPTIONS &&
    !field.other &&
    field.options.every((option) => !option.recommended && option.detail === undefined) &&
    field.options.reduce((total, option) => total + option.label.length, 0) <= SEGMENT_LETTERS
  );
}

function unitOf(field: Field): string {
  return "unit" in field && field.unit ? ` ${field.unit}` : "";
}

export default function FieldControl({
  field,
  id,
  label = field.label,
  scope,
  draft,
  segmented = false,
  disabled = false,
  onChange,
}: {
  readonly field: Field;
  readonly id: string;
  readonly label?: string;
  readonly scope: WidgetScope;
  readonly draft: Value | undefined;
  readonly segmented?: boolean;
  readonly disabled?: boolean;
  readonly onChange: (value: Value) => void;
}) {
  const value = scope.value(field.id);
  const readout = value === undefined ? "—" : scope.text(field.id) + unitOf(field);
  const hint = field.hint && <p className={`m-0 ${HINT}`}>{field.hint}</p>;

  if (field.derive !== undefined)
    return (
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span id={id} className={LABEL}>
            {label}
          </span>
          <output
            aria-labelledby={id}
            className="font-semibold whitespace-pre-line text-accent-medium tabular-nums"
          >
            {readout}
          </output>
        </div>
        {hint}
      </div>
    );

  const control = () => {
    switch (field.type) {
      case "slider":
        return (
          <Slider
            id={id}
            strong
            disabled={disabled}
            label={label}
            min={field.min}
            max={field.max}
            step={field.step}
            value={Number(value ?? field.min)}
            readout={readout}
            onChange={onChange}
          />
        );
      case "input":
      case "textarea": {
        const Input = field.type === "input" ? TextInput : TextArea;
        return (
          <Labelled id={id} label={label}>
            <Input
              id={id}
              autoComplete="off"
              disabled={disabled}
              value={typeof value === "string" ? value : ""}
              placeholder={field.placeholder ?? ""}
              maxLength={textLimit(field.type)}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
          </Labelled>
        );
      }
      case "number": {
        const typed = draft === undefined ? (field.value ?? "") : draft;
        const invalid = String(typed).trim() !== "" && value === undefined;
        return (
          <Labelled id={id} label={label + (field.unit ? `, ${field.unit}` : "")}>
            <TextInput
              id={id}
              inputMode="decimal"
              autoComplete="off"
              disabled={disabled}
              invalid={invalid}
              aria-invalid={invalid}
              value={String(typed)}
              placeholder={field.placeholder ?? ""}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
            {invalid && (
              <p className="m-0 text-caption text-err">{rangeHint(field.min, field.max)}</p>
            )}
          </Labelled>
        );
      }
      case "date":
        return (
          <Labelled id={id} label={label}>
            <TextInput
              id={id}
              type="date"
              disabled={disabled}
              value={typeof value === "string" ? value : ""}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
          </Labelled>
        );
      case "checkbox":
        return (
          <InputCheckBox disabled={disabled} checked={value === true} onChange={onChange}>
            {label}
          </InputCheckBox>
        );
      case "checkboxes":
        return (
          <Group label={label}>
            <CheckboxOptions field={field} value={value} disabled={disabled} onChange={onChange} />
          </Group>
        );
      case "radio":
      case "select":
        if (segmented && compact(field))
          return (
            <Group label={label}>
              <SegmentedControl
                label={label}
                value={value === undefined ? null : String(value)}
                options={field.options.map((option) => ({
                  value: String(option.value),
                  label: option.label,
                  disabled,
                }))}
                onChange={onChange}
              />
            </Group>
          );
        return (
          <Group label={label}>
            {field.type === "radio" || field.other ? (
              <RadioOptions
                field={field}
                name={id}
                value={value}
                disabled={disabled}
                onChange={onChange}
              />
            ) : (
              <SelectInput
                disabled={disabled}
                label={label}
                value={value === undefined ? "" : String(value)}
                searchable={field.options.length >= SEARCHABLE_FROM}
                options={field.options.map((option) => ({
                  value: String(option.value),
                  label: option.recommended ? `${option.label} · ${RECOMMENDED}` : option.label,
                }))}
                placeholder={CHOOSE_OPTION}
                onChange={onChange}
              />
            )}
          </Group>
        );
    }
  };

  return (
    <div className="grid min-w-0 gap-1.5">
      {control()}
      {hint}
    </div>
  );
}
