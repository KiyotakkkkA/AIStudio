import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useLayoutEffect, useRef, useState } from "react";
import { mdiChevronDown, mdiChevronUp, mdiClose, mdiSubdirectoryArrowRight } from "@mdi/js";
import type { DocumentSelectionDto } from "@zvs/shared";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import { SELECTIONS_LABEL, quoteText, removeSelectionLabel, selectionTitle } from "./selectionCopy";

function Quote({
  selection,
  remove,
  onOpen,
}: {
  readonly selection: DocumentSelectionDto;
  readonly onOpen: ((selection: DocumentSelectionDto) => void) | undefined;
  readonly remove: (() => void) | undefined;
}) {
  const text = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const source = selectionTitle(selection);
  const content = quoteText(selection);

  useLayoutEffect(() => {
    const element = text.current;
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    return () => resize.disconnect();
  }, [content, expanded]);

  return (
    <li className="flex w-full min-w-0 items-start gap-2" title={source}>
      <Icon path={mdiSubdirectoryArrowRight} size={16} className="mt-0.5 flex-none text-main-400" />
      <button
        type="button"
        onClick={() => onOpen?.(selection)}
        className="group/quote min-w-0 flex-1 cursor-pointer rounded-sm text-left focus-visible:outline-accent-line"
      >
        <span
          className={
            remove ? "block truncate text-[11.5px]/5 font-medium text-main-400" : "sr-only"
          }
        >
          {source}
        </span>
        <span
          ref={text}
          className={`m-0 w-full max-w-none underline-offset-2 group-hover/quote:underline group-focus-visible/quote:underline text-[12.5px]/5 whitespace-pre-wrap text-main-300 [overflow-wrap:anywhere] ${expanded ? "block" : "line-clamp-3"}`}
        >
          {content}
        </span>
      </button>
      <div className="-mt-1 flex shrink-0">
        {(clipped || expanded) && (
          <IconButton
            label={expanded ? "Свернуть фрагмент" : "Показать фрагмент целиком"}
            path={expanded ? mdiChevronUp : mdiChevronDown}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          />
        )}
        {remove && (
          <IconButton path={mdiClose} label={removeSelectionLabel(selection)} onClick={remove} />
        )}
      </div>
    </li>
  );
}

export default function SelectionQuotes({
  selections,
  onRemove,
  onOpen,
}: {
  readonly selections: readonly DocumentSelectionDto[];
  readonly onOpen: ((selection: DocumentSelectionDto) => void) | undefined;
  readonly onRemove?: (index: number) => void;
}) {
  if (!selections.length) return null;
  const list = (
    <ul
      aria-label={SELECTIONS_LABEL}
      className={`m-0 flex w-full list-none flex-col gap-2 ${onRemove ? "border-b border-line px-1 pt-1 pb-2" : "mb-1.5 p-0 pt-1"}`}
    >
      {selections.map((selection, index) => (
        <Quote
          key={[
            selection.documentId ?? selection.messageId,
            selection.page,
            selection.start,
            selection.end,
          ].join(":")}
          selection={selection}
          onOpen={onOpen}
          remove={onRemove ? () => onRemove(index) : undefined}
        />
      ))}
    </ul>
  );
  return onRemove ? (
    <ScrollArea className="max-h-[min(25vh,220px)] overscroll-contain">{list}</ScrollArea>
  ) : (
    list
  );
}
