import { useId, useState, type ReactNode } from "react";
import { InputCheckBox, InputRadio } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiAlertOutline,
  mdiArrowDown,
  mdiBookOpenOutline,
  mdiBrain,
  mdiCashMultiple,
  mdiCellphone,
  mdiChartBar,
  mdiCheck,
  mdiChip,
  mdiCircleOutline,
  mdiClockOutline,
  mdiCloudOutline,
  mdiCodeTags,
  mdiCogOutline,
  mdiDatabaseOutline,
  mdiEmailOutline,
  mdiFileDocumentOutline,
  mdiFolderOutline,
  mdiKeyOutline,
  mdiLightningBoltOutline,
  mdiLockOutline,
  mdiMinus,
  mdiPlus,
  mdiServer,
  mdiShieldOutline,
  mdiStarOutline,
  mdiAccountGroupOutline,
  mdiWeb,
} from "@mdi/js";
import Chip from "../../../ui/atoms/Chip";
import Icon from "../../../ui/atoms/Icon";
import SegmentedControl from "../../../ui/atoms/SegmentedControl";
import Button from "../../../ui/atoms/buttons/Button";
import Alert from "../../../ui/molecules/Alert";
import { RECOMMENDED } from "../questionCopy";
import { Bars, Metrics, Progress, Shares, Split, Trend } from "./Charts";
import DataTable from "./DataTable";
import { interpolate, isTrue, type Scope } from "./formula";
import type { Block, BlockOf, ICONS, LeafBlock } from "./spec";
import {
  CHECK_ANSWER,
  CONS,
  PROS,
  QUIZ_CORRECT,
  QUIZ_WRONG,
  TIMELINE_STATUS,
  checkedCount,
} from "./widgetCopy";

const ICON_PATHS: Record<(typeof ICONS)[number], string> = {
  alert: mdiAlertOutline,
  bolt: mdiLightningBoltOutline,
  book: mdiBookOpenOutline,
  brain: mdiBrain,
  chart: mdiChartBar,
  check: mdiCheck,
  chip: mdiChip,
  clock: mdiClockOutline,
  cloud: mdiCloudOutline,
  code: mdiCodeTags,
  database: mdiDatabaseOutline,
  document: mdiFileDocumentOutline,
  folder: mdiFolderOutline,
  globe: mdiWeb,
  key: mdiKeyOutline,
  lock: mdiLockOutline,
  mail: mdiEmailOutline,
  money: mdiCashMultiple,
  phone: mdiCellphone,
  server: mdiServer,
  settings: mdiCogOutline,
  shield: mdiShieldOutline,
  star: mdiStarOutline,
  users: mdiAccountGroupOutline,
};

const TIMELINE_DOTS = {
  done: "border-ok bg-ok",
  active: "border-accent-dark bg-accent-dark",
  planned: "border-line-strong bg-tile",
} as const;

function Points({
  label,
  icon,
  tone,
  items,
  scope,
}: {
  readonly label: string;
  readonly icon: string;
  readonly tone: string;
  readonly items: readonly string[];
  readonly scope: Scope;
}) {
  if (items.length === 0) return null;
  return (
    <div role="list" aria-label={label} className="grid content-start gap-1">
      {items.map((entry, index) => (
        <div key={index} role="listitem" className="flex gap-1.5">
          <Icon path={icon} size={14} className={`mt-1 shrink-0 ${tone}`} />
          <span className="min-w-0">{interpolate(entry, scope)}</span>
        </div>
      ))}
    </div>
  );
}

function Compare({ block, scope }: BlockProps<"compare">) {
  const show = (text: string) => interpolate(text, scope);
  return (
    <div className="divide-y divide-line">
      {block.items.map((entry, index) => (
        <div key={index} className="flex gap-3 py-4 first:pt-0 last:pb-0">
          <Icon
            size={20}
            className="mt-0.5 shrink-0 text-accent-medium"
            path={entry.icon ? ICON_PATHS[entry.icon] : mdiCircleOutline}
          />
          <div className="grid min-w-0 flex-1 gap-1.5">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              {show(entry.title)}
              {entry.recommended && <Chip tone="accent">{RECOMMENDED}</Chip>}
            </div>
            {entry.detail && <div className="text-main-300">{show(entry.detail)}</div>}
            {entry.pros.length + entry.cons.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-4 gap-y-1 text-ui">
                <Points
                  label={PROS}
                  icon={mdiPlus}
                  tone="text-ok"
                  items={entry.pros}
                  scope={scope}
                />
                <Points
                  label={CONS}
                  icon={mdiMinus}
                  tone="text-err"
                  items={entry.cons}
                  scope={scope}
                />
              </div>
            )}
            {entry.example && <div>«{show(entry.example)}»</div>}
            {entry.note && <div className="text-caption text-main-400">{show(entry.note)}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

function FlowNode({
  title,
  detail,
  scope,
}: {
  readonly title: string;
  readonly detail: string | undefined;
  readonly scope: Scope;
}) {
  return (
    <div className="flex-1 rounded-lg border border-line bg-main-900/60 p-3">
      <div className="font-semibold">{interpolate(title, scope)}</div>
      {detail && (
        <div className="mt-1 text-caption text-main-300">{interpolate(detail, scope)}</div>
      )}
    </div>
  );
}

function Flow({ block, scope }: BlockProps<"flow">) {
  return (
    <div role="list" className="text-center">
      {block.steps.map((step, index) => (
        <div key={index} role="listitem">
          {index > 0 && <Icon path={mdiArrowDown} className="mx-auto my-2 text-main-400" />}
          <FlowNode title={step.title} detail={step.detail} scope={scope} />
          {step.branches && (
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
              {step.branches.map((branch, position) => (
                <div key={position} className="flex min-w-0 flex-col">
                  <div className="text-caption font-medium text-accent-medium">
                    {interpolate(branch.label, scope)}
                  </div>
                  <Icon path={mdiArrowDown} className="mx-auto my-1 text-main-400" />
                  <FlowNode title={branch.title} detail={branch.detail} scope={scope} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Timeline({ block, scope }: BlockProps<"timeline">) {
  return (
    <div role="list">
      {block.items.map((entry, index) => (
        <div key={index} role="listitem" className="relative pb-4 pl-6 last:pb-0">
          {index < block.items.length - 1 && (
            <span className="absolute top-4 bottom-0 left-1.25 w-px bg-line-strong" />
          )}
          <span
            className={`absolute top-1.5 left-0 size-2.75 rounded-full border-2 ${TIMELINE_DOTS[entry.status ?? "planned"]}`}
          />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{interpolate(entry.title, scope)}</span>
            {entry.time && (
              <span className="text-caption text-main-400">{interpolate(entry.time, scope)}</span>
            )}
            {entry.status && <Chip>{TIMELINE_STATUS[entry.status]}</Chip>}
          </div>
          {entry.detail && (
            <div className="mt-0.5 text-ui text-main-300">{interpolate(entry.detail, scope)}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function Checklist({ block, scope }: BlockProps<"checklist">) {
  const [checked, setChecked] = useState(() => block.items.map((entry) => entry.checked));
  return (
    <div className="grid min-w-0 gap-2">
      <div className="text-caption text-main-400 tabular-nums" aria-live="polite">
        {checkedCount(checked.filter(Boolean).length, checked.length)}
      </div>
      {block.items.map((entry, index) => (
        <InputCheckBox
          key={index}
          checked={checked[index] === true}
          onChange={(next) =>
            setChecked((previous) => previous.map((on, at) => (at === index ? next : on)))
          }
        >
          <span className="inline-flex min-w-0 flex-col">
            <span className={checked[index] ? "text-main-400 line-through" : ""}>
              {interpolate(entry.label, scope)}
            </span>
            {entry.detail && (
              <span className="text-caption text-main-400">{interpolate(entry.detail, scope)}</span>
            )}
          </span>
        </InputCheckBox>
      ))}
    </div>
  );
}

function Quiz({ block, scope }: BlockProps<"quiz">) {
  const name = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const correct = picked === block.answer;
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-2 font-medium">{interpolate(block.question, scope)}</legend>
      {block.options.map((option) => (
        <InputRadio
          key={option}
          name={name}
          checked={picked === option}
          onChange={(on) => {
            if (!on) return;
            setPicked(option);
            setChecked(false);
          }}
        >
          {option}
        </InputRadio>
      ))}
      <div aria-live="polite">
        {checked ? (
          <div className="grid gap-1">
            <span className={`font-semibold ${correct ? "text-ok" : "text-err"}`}>
              {correct ? QUIZ_CORRECT : QUIZ_WRONG}
            </span>
            {correct && block.explanation && (
              <span className="text-main-300">{interpolate(block.explanation, scope)}</span>
            )}
          </div>
        ) : (
          <Button size="sm" disabled={picked === null} onClick={() => setChecked(true)}>
            {CHECK_ANSWER}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

function Tabs({ block, scope }: BlockProps<"tabs">) {
  const [active, setActive] = useState("0");
  return (
    <div className="grid min-w-0 gap-4">
      <SegmentedControl
        label={block.title ?? block.tabs.map((tab) => tab.label).join(", ")}
        value={active}
        options={block.tabs.map((tab, index) => ({ value: String(index), label: tab.label }))}
        onChange={setActive}
      />
      {block.tabs.map((tab, index) => (
        <div
          key={index}
          hidden={String(index) !== active}
          className={String(index) === active ? "grid min-w-0 gap-4" : undefined}
        >
          <BlockList blocks={tab.blocks} scope={scope} />
        </div>
      ))}
    </div>
  );
}

type BlockProps<T extends Block["type"]> = {
  readonly block: BlockOf<T>;
  readonly scope: Scope;
};

function renderLeaf(block: LeafBlock, scope: Scope): ReactNode {
  switch (block.type) {
    case "text":
      return <div className="whitespace-pre-line">{interpolate(block.text, scope)}</div>;
    case "metrics":
      return <Metrics block={block} scope={scope} />;
    case "bars":
      return <Bars block={block} scope={scope} />;
    case "trend":
      return <Trend block={block} scope={scope} />;
    case "share":
      return <Shares block={block} scope={scope} />;
    case "progress":
      return <Progress block={block} scope={scope} />;
    case "split":
      return <Split block={block} scope={scope} />;
    case "table":
      return <DataTable block={block} scope={scope} />;
    case "compare":
      return <Compare block={block} scope={scope} />;
    case "flow":
      return <Flow block={block} scope={scope} />;
    case "timeline":
      return <Timeline block={block} scope={scope} />;
    case "checklist":
      return <Checklist block={block} scope={scope} />;
    case "quiz":
      return <Quiz block={block} scope={scope} />;
    case "callout":
      return (
        <Alert tone={block.tone} title={block.title && interpolate(block.title, scope)}>
          {interpolate(block.text, scope)}
        </Alert>
      );
  }
}

export default function BlockList({
  blocks,
  scope,
}: {
  readonly blocks: readonly Block[];
  readonly scope: Scope;
}) {
  return blocks.map((block, index) => {
    if (block.showIf && !isTrue(block.showIf, scope)) return null;
    const titled = block.title !== undefined && block.type !== "split" && block.type !== "callout";
    return (
      <div key={index} className="grid min-w-0 gap-2.5">
        {titled && <div className="font-medium">{interpolate(block.title ?? "", scope)}</div>}
        {block.type === "tabs" ? <Tabs block={block} scope={scope} /> : renderLeaf(block, scope)}
      </div>
    );
  });
}
