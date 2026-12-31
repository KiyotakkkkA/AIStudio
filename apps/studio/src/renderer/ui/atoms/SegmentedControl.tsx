import { useId, useRef, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { LayoutGroup, motion } from "motion/react";
import Icon from "./Icon";
import { useTransition } from "../motion/fx";

export interface SegmentedControlOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: string | ReactElement;
  readonly suffix?: ReactNode;
  readonly disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  readonly value: T | null;
  readonly options: readonly SegmentedControlOption<T>[];
  readonly onChange: (value: T) => void;
  readonly label: string;
  readonly iconOnly?: boolean;
  readonly compact?: boolean;
}

const STEPS: Record<string, (index: number, count: number) => number> = {
  ArrowLeft: (index, count) => (index === 0 ? count - 1 : index - 1),
  ArrowUp: (index, count) => (index === 0 ? count - 1 : index - 1),
  ArrowRight: (index, count) => (index === count - 1 ? 0 : index + 1),
  ArrowDown: (index, count) => (index === count - 1 ? 0 : index + 1),
  Home: () => 0,
  End: (_, count) => count - 1,
};

export default function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  iconOnly = false,
  compact = false,
}: SegmentedControlProps<T>) {
  const group = useId();
  const transition = useTransition("layout");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.flatMap((option, index) => (option.disabled ? [] : [index]));
  const current = Math.max(
    0,
    enabled.findIndex((index) => options[index]?.value === value),
  );
  const focusable = enabled[current];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[event.key];
    if (step === undefined || enabled.length === 0) return;
    event.preventDefault();
    const next = enabled[step(current, enabled.length)];
    if (next === undefined) return;
    buttons.current[next]?.focus();
    buttons.current[next]?.click();
  };

  return (
    <LayoutGroup id={group}>
      <div
        role="radiogroup"
        data-segmented-control=""
        aria-label={label}
        onKeyDown={onKeyDown}
        className="inline-flex w-fit flex-wrap items-center gap-0.5 rounded-control bg-main-800 p-1"
      >
        {options.map((option, index) => {
          const checked = option.value === value;
          const showIconOnly = iconOnly && option.icon !== undefined;
          return (
            <button
              key={option.value}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={option.disabled}
              tabIndex={index === focusable ? 0 : -1}
              onClick={() => onChange(option.value)}
              className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-pill text-caption font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${showIconOnly ? "h-7 w-8" : compact ? "px-2 py-1" : "px-3 py-1"} ${
                checked ? "text-main-50" : "text-main-300 hover:text-main-100"
              }`}
            >
              {checked ? (
                <motion.span
                  layoutId="segment"
                  layoutDependency={value}
                  transition={transition}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-pill bg-main-900"
                />
              ) : null}
              {option.icon !== undefined ? (
                <span className="relative inline-flex shrink-0 items-center" aria-hidden="true">
                  {typeof option.icon === "string" ? (
                    <Icon path={option.icon} size={showIconOnly ? 15 : 14} />
                  ) : (
                    option.icon
                  )}
                </span>
              ) : null}
              <span className={showIconOnly ? "sr-only" : "relative"}>{option.label}</span>
              {option.suffix}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
