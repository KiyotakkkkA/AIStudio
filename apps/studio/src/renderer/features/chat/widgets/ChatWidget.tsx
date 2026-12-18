import { Fragment, useId, useState } from "react";
import { Card, InputCheckBox } from "@kiyotakkkka/zvs-uikit-lib";
import Questionnaire from "./Questionnaire";
import TextInput from "../../../ui/atoms/TextInput";
import SelectInput from "../../../ui/atoms/SelectInput";
import { plural } from "../../connections/connectionPresentation";
import {
  mdiArrowDown,
  mdiCircleOutline,
  mdiLightningBoltOutline,
  mdiChip,
  mdiBrain,
} from "@mdi/js";
import Icon from "../../../ui/atoms/Icon";
import Slider from "../../../ui/atoms/Slider";
import { StackedBar } from "../../../ui/molecules/StackedBar";
import { calculate, splitCounts, type Panel, type Widget } from "./spec";

const fills = ["bg-ok", "bg-info", "bg-violet-500"] as const;
const tones = ["text-ok", "text-info", "text-violet-400"];
const format = (value: number) => value.toLocaleString("ru-RU");

function Split({ spec }: { readonly spec: Extract<Widget, { type: "split" }> }) {
  const id = useId();
  const [total, setTotal] = useState(spec.total);
  const [[a, b], setShares] = useState(spec.shares);
  const counts = splitCounts(total, [a, b]);
  const parts = fills.map((fill, i) => ({ fill, key: spec.labels[i]!, value: counts[i]! }));
  return (
    <div className="space-y-4">
      <Slider
        id={id}
        label={spec.title}
        min={1}
        max={Math.min(1_000_000, Math.max(100, spec.total * 2))}
        value={total}
        readout={format(total)}
        onChange={setTotal}
      />
      <Slider
        id={id + "-a"}
        label={spec.labels[0]}
        min={0}
        max={100}
        value={a}
        readout={format(a) + "%"}
        onChange={(value) => setShares([value, Math.min(b, 100 - value)])}
      />
      <Slider
        id={id + "-b"}
        label={spec.labels[1]}
        min={0}
        max={100}
        value={b}
        readout={format(b) + "%"}
        onChange={(value) => setShares([Math.min(a, 100 - value), value])}
      />
      <StackedBar parts={parts} total={total} className="h-5 w-full" />
      <div className="space-y-2 tabular-nums" aria-live="polite">
        {parts.map((part) => (
          <div key={part.key} className="flex items-center gap-2">
            <span className={`size-2 shrink-0 rounded-full ${part.fill}`} />
            {part.key}
            <strong className="ml-auto whitespace-nowrap">{format(part.value)}</strong>
          </div>
        ))}
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-3 text-xs text-main-300">
          <div>
            {spec.labels[0]} + {spec.labels[1]}
            <div className="mt-1 text-xl font-semibold text-ok">{format(a + b)}%</div>
          </div>
          <div>
            {spec.labels[2]}
            <div className="mt-1 text-xl font-semibold text-main-50">{format(counts[2])}</div>
          </div>
        </div>
      </div>
      <div className="text-xs text-main-300">{spec.note}</div>
    </div>
  );
}

function FlowNode({ item }: { readonly item: { title: string; detail?: string | undefined } }) {
  return (
    <div className="flex-1 rounded-lg border border-line bg-main-900/60 p-3">
      <div className="font-semibold">{item.title}</div>
      {item.detail && <div className="mt-1 text-xs text-main-300">{item.detail}</div>}
    </div>
  );
}

function ByteGrid({ spec }: { readonly spec: Extract<Widget, { type: "bytes" }> }) {
  const bytes = spec.hex.toUpperCase().split(" ");
  return (
    <div className="space-y-3">
      <div className="text-xs text-main-300">{spec.title}</div>
      <div className="@container">
        <div className="grid grid-cols-2 gap-2 @[20rem]:grid-cols-4 @[40rem]:grid-cols-8">
          {bytes.map((hex, i) => {
            const mark = spec.highlights.find((h) => h.index === i);
            const tone =
              mark?.tone === "green"
                ? "border-ok bg-ok-soft"
                : mark?.tone === "purple"
                  ? "border-violet-500 bg-violet-500/10"
                  : "border-main-600 bg-main-800";
            return (
              <div
                key={i}
                title={mark?.label}
                className={`rounded-xl border-2 py-3 text-center font-mono ${tone}`}
              >
                <div className="text-xl font-semibold">{hex}</div>
                <div className="mt-2 text-[11px] text-main-300">
                  {parseInt(hex, 16).toString(2).padStart(8, "0")}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 text-xs">
        {Array.from(new Set(spec.highlights.map((h) => h.label))).map((label) => (
          <span key={label} className="flex items-center gap-1">
            <span
              className={`size-2 rounded-full ${spec.highlights.find((h) => h.label === label)?.tone === "green" ? "bg-ok" : "bg-violet-500"}`}
            />
            {label}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 text-lg font-semibold">
        <div>
          <div className="text-xs font-normal text-main-300">Размер</div>
          {plural(bytes.length, "байт", "байта", "байт")}
        </div>
        <div>
          <div className="text-xs font-normal text-main-300">Длина</div>
          {plural(bytes.length * 8, "бит", "бита", "бит")}
        </div>
      </div>
    </div>
  );
}

function Trend({
  rows,
}: {
  readonly rows: readonly { label: string; result: number | null; unit?: string | undefined }[];
}) {
  const values = rows.flatMap((r) => (r.result === null ? [] : [r.result]));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const points = rows.map(({ result }, i) => ({
    x: 5 + (90 * i) / (rows.length - 1),
    y: result === null ? null : high === low ? 50 : 90 - 80 * ((result - low) / (high - low)),
  }));
  return (
    <div aria-live="polite">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="h-32 w-full text-accent-medium"
      >
        {[10, 50, 90].map((y) => (
          <line
            key={y}
            x1="0"
            x2="100"
            y1={y}
            y2={y}
            className="stroke-line"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {points.map(({ x, y }, i) => {
          const prev = points[i - 1];
          if (y === null) return null;
          return (
            <Fragment key={i}>
              {prev && prev.y !== null && (
                <line
                  x1={prev.x}
                  y1={prev.y}
                  x2={x}
                  y2={y}
                  stroke="currentColor"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <line
                x1={x}
                x2={x}
                y1={y}
                y2={y}
                strokeLinecap="round"
                stroke="currentColor"
                strokeWidth={6}
                vectorEffect="non-scaling-stroke"
              />
            </Fragment>
          );
        })}
      </svg>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        {rows.map(({ label, result, unit }, i) => (
          <div key={i}>
            {label}{" "}
            <strong>
              {result === null ? "—" : format(result)} {unit}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function InteractivePanel({ spec }: { readonly spec: Panel }) {
  const prefix = useId();
  const [values, setValues] = useState(
    () => new Map<string, string | number | boolean>(spec.controls.map((c) => [c.id, c.value])),
  );
  const display = (id: string) => {
    const c = spec.controls.find((field) => field.id === id);
    const v = values.get(id);
    if (c?.type === "select") return c.options.find((o) => o.value === v)?.label ?? "";
    if (typeof v === "boolean") return v ? "Да" : "Нет";
    return typeof v === "number" ? format(v) : String(v ?? "");
  };
  return (
    <div className="space-y-4">
      <div className="font-semibold">{spec.title}</div>
      {spec.controls.map((c) => {
        const id = prefix + c.id;
        const value = values.get(c.id);
        const change = (next: string | boolean | number) =>
          setValues((prev) => new Map(prev).set(c.id, next));
        switch (c.type) {
          case "input":
            return (
              <div key={id}>
                <label htmlFor={id}>{c.label}</label>
                <TextInput
                  id={id}
                  autoComplete="off"
                  maxLength={100}
                  value={String(value)}
                  onChange={(e) => change(e.currentTarget.value)}
                />
              </div>
            );
          case "checkbox":
            return (
              <InputCheckBox key={id} checked={value === true} onChange={change}>
                {c.label}
              </InputCheckBox>
            );
          case "slider":
            return (
              <Slider
                key={id}
                id={id}
                label={c.label}
                min={c.min}
                max={c.max}
                value={Number(value)}
                readout={display(c.id)}
                onChange={change}
              />
            );
          case "select":
            return (
              <div key={id}>
                {c.label}
                <SelectInput
                  label={c.label}
                  value={String(value)}
                  options={c.options.map((o) => ({ label: o.label, value: String(o.value) }))}
                  onChange={(v) => change(Number(v))}
                />
              </div>
            );
        }
      })}
      {spec.blocks.map((block, i) => {
        if (block.type === "text")
          return (
            <div key={i}>
              {block.text.replace(/\{([^{}]+)\}/gu, (_, id: string) => display(id))}
            </div>
          );
        if (block.type !== "metrics" && block.type !== "bars" && block.type !== "trend")
          return <Content key={i} spec={block} />;
        const rows = block.items.map((item) => ({
          ...item,
          result: calculate(item.value, values),
        }));
        if (block.type === "trend") return <Trend key={i} rows={rows} />;
        const max = Math.max(0, ...rows.map((r) => r.result ?? 0));
        return (
          <div
            key={i}
            aria-live="polite"
            className={
              block.type === "metrics"
                ? "grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3"
                : "space-y-3"
            }
          >
            {rows.map(({ label, result, unit }, j) => {
              const readout = result === null ? "—" : format(result) + (unit ? " " + unit : "");
              return block.type === "metrics" ? (
                <div key={j} className="border-t border-line pt-2">
                  <div className="text-xs text-main-300">{label}</div>
                  <strong className="text-xl tabular-nums">{readout}</strong>
                </div>
              ) : (
                <div key={j}>
                  <div className="mb-1 flex justify-between gap-2">
                    {label}
                    <strong>{readout}</strong>
                  </div>
                  <StackedBar
                    total={max}
                    className="h-2"
                    parts={[{ key: label, value: result ?? 0, fill: fills[j % 3]! }]}
                  />
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Content({ spec }: { readonly spec: Exclude<Widget, { type: "form" }> }) {
  switch (spec.type) {
    case "panel":
      return <InteractivePanel spec={spec} />;
    case "bytes":
      return <ByteGrid spec={spec} />;
    case "split":
      return <Split spec={spec} />;
    case "compare":
      return (
        <div className="divide-y divide-line">
          {spec.items.map((item, i) => (
            <div key={i} className="flex gap-3 py-4 first:pt-0 last:pb-0">
              <Icon
                size={21}
                className={`shrink-0 ${tones[i] ?? "text-main-300"}`}
                path={
                  item.icon
                    ? { bolt: mdiLightningBoltOutline, chip: mdiChip, brain: mdiBrain }[item.icon]
                    : mdiCircleOutline
                }
              />
              <div className="min-w-0 space-y-1">
                <div className="font-semibold">{item.title}</div>
                <div className="text-main-300">{item.detail}</div>
                {item.example && <div>«{item.example}»</div>}
                {item.note && <div className="text-xs text-main-300">{item.note}</div>}
              </div>
            </div>
          ))}
        </div>
      );
    case "flow":
      return (
        <div className="text-center">
          {spec.steps.map((step, i) => (
            <Fragment key={i}>
              {i > 0 && <Icon path={mdiArrowDown} className="mx-auto my-2 text-main-300" />}
              <FlowNode item={step} />
              {step.branches && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {step.branches.map((branch, j) => (
                    <div key={j} className="flex min-w-0 flex-col">
                      <div className={j === 0 ? "text-ok" : "text-warn"}>{branch.label}</div>
                      <Icon path={mdiArrowDown} className="mx-auto my-1 text-main-300" />
                      <FlowNode item={branch} />
                    </div>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      );
  }
}

export default function ChatWidget({
  spec,
  onAnswers,
}: {
  readonly spec: Widget;
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
}) {
  return (
    <Card className="min-w-0 rounded-card border border-line bg-tile p-4 [overflow-wrap:anywhere]">
      {spec.type === "form" ? (
        <Questionnaire spec={spec} send={onAnswers} />
      ) : (
        <Content spec={spec} />
      )}
    </Card>
  );
}
