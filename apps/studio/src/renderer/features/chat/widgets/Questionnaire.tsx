import { useId, useState } from "react";
import { InputCheckBox, InputRadio } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../../ui/atoms/buttons/Button";
import TextInput from "../../../ui/atoms/TextInput";
import TextArea from "../../../ui/atoms/TextArea";
import SelectInput from "../../../ui/atoms/SelectInput";
import Slider from "../../../ui/atoms/Slider";
import { formatAnswers, type AnswerForm, type Answers } from "./spec";

export const SEND_ANSWERS = "Отправить ответы";
export const ANSWERS_SENT = "Ответы отправлены";

export default function Questionnaire({
  spec,
  send,
}: {
  readonly spec: AnswerForm;
  readonly send: ((text: string) => Promise<boolean>) | undefined;
}) {
  const prefix = useId();
  const [answers, setAnswers] = useState<Answers>(() => new Map());
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");
  const locked = status === "sending" || status === "sent";
  const message = formatAnswers(spec, answers);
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
        const raw = answers.get(f.id);
        const value = typeof raw === "string" ? raw : "";
        const selected = Array.isArray(raw) ? raw : [];
        const change = (next: string | string[]) => {
          setAnswers((prev) => new Map(prev).set(f.id, next));
          setStatus("ready");
        };
        const label = `${(i + 1).toLocaleString("ru-RU")}. ${f.label}${f.required ? "" : " (необязательно)"}`;
        if (f.type === "slider") {
          const n = value ? Number(value) : f.value;
          return (
            <Slider
              key={id}
              id={id}
              disabled={locked}
              label={label}
              min={f.min}
              max={f.max}
              value={n}
              readout={n.toLocaleString("ru-RU")}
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
                disabled={locked}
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
          <fieldset key={id} disabled={locked} className="grid min-w-0 gap-2">
            <legend className="mb-2 font-semibold">{label}</legend>
            {f.type === "select" ? (
              <SelectInput
                disabled={locked}
                label={label}
                value={value}
                options={f.options.map((option) => ({ value: option, label: option }))}
                placeholder="Выберите вариант"
                onChange={change}
              />
            ) : (
              f.options.map((option) =>
                f.type === "radio" ? (
                  <InputRadio
                    key={option}
                    name={id}
                    checked={value === option}
                    onChange={(checked) => {
                      if (checked) change(option);
                    }}
                  >
                    {option}
                  </InputRadio>
                ) : (
                  <InputCheckBox
                    key={option}
                    checked={selected.includes(option)}
                    onChange={(checked) =>
                      change(
                        f.options.filter((o) => (o === option ? checked : selected.includes(o))),
                      )
                    }
                  >
                    {option}
                  </InputCheckBox>
                ),
              )
            )}
          </fieldset>
        );
      })}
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
