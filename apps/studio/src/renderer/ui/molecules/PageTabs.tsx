import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import SegmentedControl, { type SegmentedControlOption } from "../atoms/SegmentedControl";
import { InlineSkeleton, PAGE_LOADING } from "./LoadingSkeleton";

interface PageTab<T extends string> extends Omit<SegmentedControlOption<T>, "suffix"> {
  readonly count?: number | null;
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
      <div className="w-max">
        <SegmentedControl
          label={label}
          value={value}
          onChange={onChange}
          compact={compact}
          options={tabs.map(({ count, ...tab }) => ({
            ...tab,
            label:
              typeof count === "number"
                ? `${tab.label} ${count.toLocaleString("ru-RU")}`
                : tab.label,
            suffix:
              count === null ? (
                <InlineSkeleton label={PAGE_LOADING} className="relative w-5" />
              ) : null,
          }))}
        />
      </div>
    </ScrollArea>
  );
}
