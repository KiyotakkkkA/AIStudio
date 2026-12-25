import { useId, useState } from "react";
import Slider from "../../../ui/atoms/Slider";
import { MeterBar, StackedBar, percent } from "../../../ui/molecules/StackedBar";
import { displayValue, interpolate, numeric, type Expr, type Scope } from "./formula";
import { exprText } from "./scope";
import { splitCounts } from "./splitCounts";
import type { BlockOf } from "./spec";

const FILLS = [
  "bg-accent-dark",
  "bg-info",
  "bg-violet-500",
  "bg-warn",
  "bg-ok",
  "bg-main-400",
  "bg-accent-dark/50",
  "bg-info/50",
] as const;
const STROKES = ["text-accent-medium", "text-info", "text-violet-500", "text-warn"] as const;
const SPLIT_LIMIT = 1_000_000;

type ChartProps<T extends "metrics" | "bars" | "trend" | "share" | "progress" | "split"> = {
  readonly block: BlockOf<T>;
  readonly scope: Scope;
};

function withUnit(value: number | null, unit: string | undefined, scope: Scope): string {
  if (value === null) return "—";
  return displayValue(value) + (unit ? ` ${interpolate(unit, scope)}` : "");
}

function itemText(value: Expr, unit: string | undefined, scope: Scope): string {
  const amount = value.op === "template" ? null : numeric(value, scope);
  return amount === null ? exprText(value, scope) : withUnit(amount, unit, scope);
}

function Legend({ fill, label }: { readonly fill: string; readonly label: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className={`size-2 shrink-0 rounded-full ${fill}`} />
      {label}
    </span>
  );
}

export function Metrics({ block, scope }: ChartProps<"metrics">) {
  return (
    <dl
      aria-live="polite"
      className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3"
    >
      {block.items.map((entry, index) => (
        <div key={index} className="border-t border-line pt-2">
          <dt className="text-caption text-main-300">{interpolate(entry.label, scope)}</dt>
          <dd className="m-0 text-xl font-semibold tabular-nums">
            {itemText(entry.value, entry.unit, scope)}
          </dd>
          {entry.note && (
            <dd className="m-0 text-caption text-main-400">{interpolate(entry.note, scope)}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function Bars({ block, scope }: ChartProps<"bars">) {
  const values = block.items.map((entry) => numeric(entry.value, scope));
  const low = Math.min(0, ...values.map((value) => value ?? 0));
  const range = Math.max(0, ...values.map((value) => value ?? 0)) - low;
  const place = (value: number) => (range === 0 ? 0 : (value / range) * 100);
  return (
    <div className="grid min-w-0 gap-3">
      {block.items.map((entry, index) => {
        const value = values[index] ?? null;
        return (
          <div key={index}>
            <div className="mb-1 flex justify-between gap-2">
              <span>{interpolate(entry.label, scope)}</span>
              <strong className="tabular-nums">{withUnit(value, entry.unit, scope)}</strong>
            </div>
            <div className="relative h-2 overflow-hidden rounded-full bg-main-700">
              <span
                data-negative={value !== null && value < 0}
                className="absolute inset-y-0 rounded-full bg-accent-dark data-[negative=true]:bg-info anim-on:transition-all anim-on:duration-300"
                style={{
                  left: `${String(place(Math.min(0, value ?? 0) - low))}%`,
                  width: `${String(place(Math.abs(value ?? 0)))}%`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Shares({ block, scope }: ChartProps<"share">) {
  const parts = block.items.map((entry, index) => ({
    key: String(index),
    label: interpolate(entry.label, scope),
    unit: entry.unit,
    value: Math.max(0, numeric(entry.value, scope) ?? 0),
    fill: FILLS[index % FILLS.length]!,
  }));
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="grid min-w-0 gap-3">
      <StackedBar parts={parts} total={total} className="h-4 w-full" />
      <div className="grid gap-1.5 tabular-nums">
        {parts.map((part) => (
          <div key={part.key} className="flex items-baseline justify-between gap-3">
            <Legend fill={part.fill} label={part.label} />
            <span className="whitespace-nowrap">
              <strong>{withUnit(part.value, part.unit, scope)}</strong>
              <span className="ml-2 text-caption text-main-400">{percent(part.value, total)}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Progress({ block, scope }: ChartProps<"progress">) {
  return (
    <div className="grid min-w-0 gap-3">
      {block.items.map((entry, index) => {
        const value = numeric(entry.value, scope);
        const max = numeric(entry.max, scope);
        return (
          <div key={index}>
            <div className="mb-1 flex justify-between gap-2">
              <span>{interpolate(entry.label, scope)}</span>
              <strong className="tabular-nums">
                {displayValue(value ?? undefined)} / {withUnit(max, entry.unit, scope)}
              </strong>
            </div>
            <MeterBar
              value={Math.max(0, value ?? 0)}
              total={Math.max(0, max ?? 0)}
              fill="bg-accent-dark"
              className="block h-2 w-full"
            />
          </div>
        );
      })}
    </div>
  );
}

export function Trend({ block, scope }: ChartProps<"trend">) {
  const { labels } = block;
  const rows = block.lines.map((line) => ({
    label: line.label === undefined ? undefined : interpolate(line.label, scope),
    points: line.points.map((point) => {
      const value = numeric(point.value, scope);
      return { value, text: withUnit(value, point.unit, scope) };
    }),
  }));
  const known = rows.flatMap((row) => row.points.flatMap((point) => point.value ?? []));
  const low = Math.min(...known);
  const high = Math.max(...known);
  const x = (index: number) => 2 + (96 * index) / (labels.length - 1);
  const y = (value: number) => (high === low ? 50 : 95 - (90 * (value - low)) / (high - low));
  return (
    <div className="grid min-w-0 gap-3">
      {rows.some((row) => row.label !== undefined) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
          {rows.map((row, index) => (
            <Legend key={index} fill={FILLS[index]!} label={row.label ?? ""} />
          ))}
        </div>
      )}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <div
          aria-hidden="true"
          className="flex flex-col justify-between text-right font-mono text-meta text-main-400"
        >
          {known.length > 0 && <span>{displayValue(high)}</span>}
          {high > low && <span>{displayValue(low)}</span>}
        </div>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="h-32 w-full"
        >
          {[5, 50, 95].map((line) => (
            <line
              key={line}
              x1="0"
              x2="100"
              y1={line}
              y2={line}
              className="stroke-line"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {rows.map((row, index) => (
            <g key={index} className={STROKES[index]} stroke="currentColor" strokeLinecap="round">
              {row.points.map(({ value, text }, at) => {
                if (value === null) return null;
                const next = row.points[at + 1]?.value ?? null;
                return (
                  <g key={at}>
                    {next !== null && (
                      <line
                        x1={x(at)}
                        y1={y(value)}
                        x2={x(at + 1)}
                        y2={y(next)}
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <line
                      x1={x(at)}
                      x2={x(at)}
                      y1={y(value)}
                      y2={y(value)}
                      strokeWidth={7}
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>{`${interpolate(labels[at] ?? "", scope)} · ${text}`}</title>
                    </line>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      </div>
      {rows.length === 1 ? (
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-caption text-main-300">
          {labels.map((label, index) => (
            <div key={index}>
              {interpolate(label, scope)}{" "}
              <strong className="text-main-50 tabular-nums">{rows[0]?.points[index]?.text}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th />
                {labels.map((label, index) => (
                  <th key={index} scope="col">
                    {interpolate(label, scope)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <th scope="row">{row.label}</th>
                  {row.points.map((point, at) => (
                    <td key={at} className="whitespace-nowrap tabular-nums">
                      {point.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function clamped(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, Math.round(value)));
}

export function Split({ block, scope }: ChartProps<"split">) {
  const id = useId();
  const [ownTotal, setTotal] = useState(block.total);
  const [ownShares, setShares] = useState(block.shares);
  const linkedTotal = block.linkedTotal && numeric(block.linkedTotal, scope);
  const linked = block.linkedShares?.map((share) => numeric(share, scope));
  if (linkedTotal === null || linked?.includes(null)) return <div>—</div>;
  const total = linkedTotal === undefined ? ownTotal : clamped(linkedTotal, 1, SPLIT_LIMIT);
  const first = linked ? clamped(linked[0] ?? 0, 0, 100) : ownShares[0];
  const second = linked ? clamped(linked[1] ?? 0, 0, 100 - first) : ownShares[1];
  const labels = block.labels.map((label) => interpolate(label, scope));
  const counts = splitCounts(total, [first, second]);
  const parts = labels.map((key, index) => ({
    key,
    value: counts[index] ?? 0,
    fill: FILLS[index]!,
  }));
  const shares = [
    {
      value: first,
      set: (value: number) => setShares([value, Math.min(second, 100 - value)]),
    },
    {
      value: second,
      set: (value: number) => setShares([Math.min(first, 100 - value), value]),
    },
  ];
  return (
    <div className="grid min-w-0 gap-4">
      <Slider
        id={id}
        strong
        label={interpolate(block.title, scope)}
        min={1}
        disabled={linkedTotal !== undefined}
        max={Math.min(SPLIT_LIMIT, Math.max(100, total, block.total * 2))}
        value={total}
        readout={displayValue(total)}
        onChange={setTotal}
      />
      {shares.map((share, index) => (
        <Slider
          key={index}
          id={`${id}-${String(index)}`}
          strong
          label={labels[index] ?? ""}
          min={0}
          max={100}
          disabled={linked !== undefined}
          value={share.value}
          readout={`${displayValue(share.value)}%`}
          onChange={share.set}
        />
      ))}
      <StackedBar parts={parts} total={total} className="h-4 w-full" />
      <div className="grid gap-1.5 tabular-nums" aria-live="polite">
        {parts.map((part) => (
          <div key={part.key} className="flex items-baseline justify-between gap-3">
            <Legend fill={part.fill} label={part.key} />
            <span className="whitespace-nowrap">
              <strong>{displayValue(part.value)}</strong>
              <span className="ml-2 text-caption text-main-400">{percent(part.value, total)}</span>
            </span>
          </div>
        ))}
      </div>
      {block.note && (
        <div className="text-caption text-main-400">{interpolate(block.note, scope)}</div>
      )}
    </div>
  );
}
