import type { ReactNode } from "react";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import TextInput from "../atoms/TextInput";

interface EntityListSearch {
  readonly value: string;
  readonly label: string;
  readonly placeholder: string;
  readonly onChange: (value: string) => void;
}

export interface EntityListPanelProps {
  readonly heading: string;
  readonly search?: EntityListSearch;
  readonly filters?: ReactNode;
  readonly scroll?: boolean;
  readonly children: ReactNode;
}

export default function EntityListPanel({
  heading,
  search,
  filters,
  scroll = true,
  children,
}: EntityListPanelProps) {
  return (
    <div className="flex min-h-0 w-[clamp(15rem,22vw,21rem)] flex-none flex-col gap-2.5 py-2 pr-2 pl-5">
      <div className="flex-none px-1 text-sm font-semibold tracking-tight text-main-200">
        {heading}
      </div>
      {search === undefined ? null : (
        <TextInput
          preset="search"
          aria-label={search.label}
          placeholder={search.placeholder}
          value={search.value}
          onChange={(event) => {
            search.onChange(event.target.value);
          }}
        />
      )}
      {filters === undefined ? null : (
        <div className="flex flex-none flex-wrap gap-1.5">{filters}</div>
      )}
      {scroll ? (
        <ScrollArea className="min-h-0 flex-1 pr-1">
          <div className="flex flex-col gap-1">{children}</div>
        </ScrollArea>
      ) : (
        <div className="flex flex-col gap-1">{children}</div>
      )}
    </div>
  );
}
