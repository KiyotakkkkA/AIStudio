import type { PointerEvent } from "react";
import { observer } from "mobx-react-lite";
import { RESIZE_VIEW } from "../explorer/explorerCopy";
import NoteContent, { NoteRemoveDialog } from "./NoteContent";
import type NotesStore from "./NotesStore";
import { NOTE_VIEW_LABEL } from "./notesCopy";

export default observer(function NoteView({ notes }: { readonly notes: NotesStore }) {
  if (!notes.viewOpen) return null;

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget;
    const view = handle.parentElement;
    if (view === null) return;
    handle.setPointerCapture(event.pointerId);
    const right = view.getBoundingClientRect().right;
    const thread = view.previousElementSibling?.getBoundingClientRect();
    const limit = thread === undefined ? Infinity : right - thread.left - 420;
    const move = (next: globalThis.PointerEvent) => {
      notes.setViewWidth(Math.min(limit, right - next.clientX));
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };

  return (
    <section
      aria-label={NOTE_VIEW_LABEL}
      style={{ width: `${String(notes.viewWidth)}px` }}
      className="relative flex min-h-0 min-w-0 flex-col border-l border-line bg-main-900 @max-[820px]/reading:absolute @max-[820px]/reading:inset-0 @max-[820px]/reading:z-20 @max-[820px]/reading:w-auto! @max-[820px]/reading:border-l-0"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={RESIZE_VIEW}
        onPointerDown={startResize}
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize hover:bg-accent-line @max-[820px]/reading:hidden"
      />
      <NoteContent notes={notes} docked />
      <NoteRemoveDialog notes={notes} />
    </section>
  );
});
