import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { DocumentSelectionDto } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import { paint } from "../../viewer/highlights";
import { quoteRange } from "../../viewer/viewerModel";
import { selectionLocation } from "./citations";
import type ChatStore from "./ChatStore";

const highlight = "zvs-chat-quote";

export default function useQuoteNavigation(
  store: ChatStore,
  viewport: RefObject<HTMLDivElement | null>,
  pinned: RefObject<boolean>,
) {
  const { viewer } = useStore();
  const revision = useRef(0);
  const conversation = store.active?.id;
  useLayoutEffect(() => {
    const clear = () => {
      revision.current++;
      paint(highlight, []);
    };
    document.addEventListener("pointerdown", clear);
    return () => {
      document.removeEventListener("pointerdown", clear);
      clear();
    };
  }, [conversation]);

  return useCallback(
    async (selection: DocumentSelectionDto) => {
      const request = ++revision.current;
      paint(highlight, []);
      if (selection.documentId !== null) {
        await viewer.openSelection(
          { ...selection, documentId: selection.documentId },
          selectionLocation(selection),
        );
        return;
      }
      const id = selection.messageId;
      if (!id || !(await store.revealMessage(id)) || request !== revision.current) return;
      store.stats.close();
      requestAnimationFrame(() => {
        if (request !== revision.current) return;
        const scroller = viewport.current;
        const answer = scroller?.querySelector<HTMLElement>(
          `[data-message-id="${CSS.escape(id)}"]`,
        );
        if (!answer || !scroller) return;
        pinned.current = false;
        const blocks = Array.from(answer.querySelectorAll("[data-answer-quote]"));
        const range = quoteRange(blocks, selection);
        if (!range) {
          answer.scrollIntoView({ block: "center" });
          return;
        }
        paint(highlight, [range]);
        const rect = range.getBoundingClientRect();
        const frame = scroller.getBoundingClientRect();
        scroller.scrollTop += rect.top - frame.top - Math.max(12, (frame.height - rect.height) / 2);
      });
    },
    [store, viewer, viewport, pinned],
  );
}
