import { useId, useState, type ReactNode } from "react";
import { InputCheckBox, InputRadio } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../../ui/atoms/buttons/Button";
import TextInput from "../../../ui/atoms/TextInput";
import TextArea from "../../../ui/atoms/TextArea";
import SelectInput from "../../../ui/atoms/SelectInput";
import Slider from "../../../ui/atoms/Slider";
import Chip from "../../../ui/atoms/Chip";
import { RECOMMENDED } from "../questionCopy";
import {
  formatAnswers,
  resolveValues,
  formula,
  type AnswerForm,
  type Answers,
  type Values,
} from "./spec";

export const SEND_ANSWERS = "Отправить ответы";
export const ANSWERS_SENT = "Ответы отправлены";

export default function Questionnaire({
  spec,
  send,
  renderBlocks,
}: {
  readonly spec: AnswerForm;
  readonly renderBlocks: (values: Values) => ReactNode;
  readonly send: ((text: string) => Promise<boolean>) | undefined;
}) {
  const prefix = useId();
  const [answers, setAnswers] = useState<Answers>(() => new Map());
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");
  const locked = status === "sending" || status === "sent";
  const resolved = resolveValues(spec, answers);
  const message = formatAnswers(spec, resolved);
  async function submit() {
    if (!send || !message || locked) return;
    setStatus("sending");
    try {
      setStatus((await send(message)) ? "sent" : "failed");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="grid min-w-0 gap-5">
      <div className="text-base font-semibold">{spec.title}</div>
      {spec.fields.map((f, i) => {
        const id = prefix + f.id;
        const raw = resolved.get(f.id);
        const disabled = locked || formula(f) !== undefined;
        const value = typeof raw === "string" ? raw : "";
        const selected = Array.isArray(raw) ? raw : [];
        const change = (next: string | string[]) => {
          setAnswers((prev) => new Map(prev).set(f.id, next));
          setStatus("ready");
        };
        const label = `${(i + 1).toLocaleString("ru-RU")}. ${f.label}${f.required ? "" : " (необязательно)"}`;
        if (f.type === "slider") {
          const n = Number(raw ?? f.min);
          return (
            <Slider
              key={id}
              id={id}
              disabled={disabled}
              label={label}
              min={f.min}
              max={f.max}
              value={n}
              readout={raw === undefined ? "—" : n.toLocaleString("ru-RU")}
              onChange={(v) => change(String(v))}
            />
          );
        }
        if (f.type === "input" || f.type === "textarea") {
          const Field = f.type === "input" ? TextInput : TextArea;
          return (
            <div key={id} className="space-y-2">
              <label className="block font-semibold" htmlFor={id}>
                {label}
              </label>
              <Field
                id={id}
                autoComplete="off"
                disabled={disabled}
                value={value}
                placeholder={f.placeholder ?? ""}
                maxLength={f.type === "input" ? 300 : 2000}
                onChange={(e) => change(e.currentTarget.value)}
              />
            </div>
          );
        }
        if (!("options" in f)) return null;
        return (
          <fieldset key={id} disabled={disabled} className="grid min-w-0 gap-2">
            <legend className="mb-2 font-semibold">{label}</legend>
            {f.type === "select" ? (
              <SelectInput
                disabled={disabled}
                label={label}
                value={value}
                options={f.options.map((o) => ({
                  value: o.label,
                  label: o.recommended ? `${o.label} · ${RECOMMENDED}` : o.label,
                }))}
                placeholder="Выберите вариант"
                onChange={change}
              />
            ) : (
              f.options.map(({ label: option, recommended }) => {
                const content = (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {option}
                    {recommended && <Chip tone="accent">{RECOMMENDED}</Chip>}
                  </span>
                );
                return f.type === "radio" ? (
                  <InputRadio
                    key={option}
                    name={id}
                    checked={value === option}
                    onChange={(checked) => {
                      if (checked) change(option);
                    }}
                  >
                    {content}
                  </InputRadio>
                ) : (
                  <InputCheckBox
                    key={option}
                    checked={selected.includes(option)}
                    onChange={(checked) =>
                      change(
                        f.options
                          .map((o) => o.label)
                          .filter((o) => (o === option ? checked : selected.includes(o))),
                      )
                    }
                  >
                    {content}
                  </InputCheckBox>
                );
              })
            )}
          </fieldset>
        );
      })}
      {renderBlocks(resolved)}
      <div className="grid min-w-0 gap-2 border-t border-line pt-3">
        {status === "failed" && (
          <div role="alert">Не удалось отправить ответы. Повторите попытку.</div>
        )}
        <Button tone="primary" disabled={!message || !send || locked} onClick={() => void submit()}>
          {status === "sent" ? ANSWERS_SENT : status === "sending" ? "Отправка…" : SEND_ANSWERS}
        </Button>
      </div>
    </div>
  );
}
