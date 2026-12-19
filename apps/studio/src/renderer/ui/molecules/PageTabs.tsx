import { ScrollArea, Switcher } from "@kiyotakkkka/zvs-uikit-lib";
import Icon from "../atoms/Icon";
import { InlineSkeleton, PAGE_LOADING } from "./LoadingSkeleton";

interface PageTab<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: string;
  readonly count?: number | null;
  readonly disabled?: boolean;
}

export interface PageTabsProps<T extends string> {
  readonly value: T;
  readonly tabs: readonly PageTab<T>[];
  readonly onChange: (value: T) => void;
  readonly label: string;
  readonly compact?: boolean;
}

export default function PageTabs<T extends string>({
  value,
  tabs,
  onChange,
  label,
  compact = false,
}: PageTabsProps<T>) {
  return (
    <ScrollArea orientation="horizontal" className="min-w-0 max-w-full flex-none">
      <Switcher.Root
        model={value}
        onModelChange={(next) => {
          const tab = tabs.find((entry) => entry.value === next);
          if (tab !== undefined) onChange(tab.value);
        }}
        label={label}
        rounded=""
        className="w-max min-w-max gap-1.5 rounded-none border-transparent bg-transparent p-0"
      >
        {tabs.map((tab) => (
          <Switcher.Option
            key={tab.value}
            value={tab.value}
            disabled={tab.disabled}
            className={`gap-2 rounded-[11px] font-semibold whitespace-nowrap bg-tile text-main-300 enabled:hover:bg-main-700 enabled:hover:text-main-50 aria-checked:bg-accent-dark aria-checked:text-on-accent aria-checked:enabled:hover:bg-accent-dark aria-checked:enabled:hover:text-on-accent ${compact ? "flex-none h-8 px-3 text-[12.5px]" : "flex-none h-9 px-3.5 text-[13px]"}`}
          >
            {tab.icon ? <Icon path={tab.icon} size={15} /> : null}
            {tab.label}
            {tab.count === undefined ? null : tab.count === null ? (
              <InlineSkeleton label={PAGE_LOADING} className="w-5" />
            ) : (
              <span className="text-xs font-semibold tabular-nums">
                {tab.count.toLocaleString("ru-RU")}
              </span>
            )}
          </Switcher.Option>
        ))}
      </Switcher.Root>
    </ScrollArea>
  );
}
