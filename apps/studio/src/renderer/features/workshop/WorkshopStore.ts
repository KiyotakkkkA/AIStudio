import type { RunStyle } from "./pdf-editor/pdfFonts";
import type { ServiceId } from "./workshopServices";
import { selectionValue, replaceFragments, type PdfSelection } from "./pdf-editor/pdfSelection";
import { makeAutoObservable, runInAction } from "mobx";
import type { PDFDocumentProxy as PdfDocument } from "pdfjs-dist";

export interface Source {
  name: string;
  bytes: Uint8Array;
  pdf: PdfDocument;
  destroy: () => Promise<void>;
}
export type Point = { x: number; y: number };
export type Tool = "replace" | "text" | "signature" | "highlight" | "pen" | "cover";
export interface Mark {
  item?: number;
  originalText?: string;
  style?: RunStyle;
  tool: Tool;
  points: Point[];
  text: string;
  size: number;
  color: string;
  rotation: number;
}
export type TextDraft = Mark & { selection?: PdfSelection };
export interface Sheet {
  source: Source;
  number: number;
  rotation: number;
  marks: Mark[];
}
interface Snapshot {
  pages: Sheet[];
  index: number;
}
export const empty = (): Snapshot => ({ pages: [], index: 0 });
export const invalidRange = "Проверьте номера страниц и границы диапазонов.";
export function selectPages(pages: Sheet[], range: string) {
  if (!range.trim()) return pages;
  const selected = new Set<Sheet>();
  for (const part of range.split(",")) {
    const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part);
    if (!match) return [];
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (start < 1 || start > end || end > pages.length) return [];
    for (let i = start - 1; i < end; i++) {
      const page = pages[i];
      if (page) selected.add(page);
    }
  }
  return [...selected];
}

export default class WorkshopStore {
  service: ServiceId = "pdf";
  state = empty();
  past: Snapshot[] = [];
  future: Snapshot[] = [];
  sources: Source[] = [];
  replacement: TextDraft | null = null;
  editSelection(selection: PdfSelection) {
    const first = selection.fragments[0];
    if (first)
      this.selectText({ ...first.run, selection, text: selectionValue(selection.fragments) });
  }
  updateText(text: string) {
    if (this.replacement) this.selectText({ ...this.replacement, text });
  }
  selectText(mark: TextDraft | null) {
    this.replacement = mark;
  }
  applyText() {
    const mark = this.replacement;
    if (!mark || !this.page) return;
    if (mark.tool === "text") {
      if (mark.text.trim()) this.add(mark);
      return;
    }
    const current = this.page.marks;
    const edits = mark.selection ? replaceFragments(mark.selection.fragments, mark.text) : [mark];
    const changed = edits.filter(
      (edit) =>
        edit.text !== (current.find((m) => m.item === edit.item)?.text ?? edit.originalText),
    );
    if (!changed.length) {
      this.replacement = null;
      return;
    }
    const replaced = new Set(changed.map((m) => m.item));
    this.change({
      marks: [
        ...current.filter((m) => !replaced.has(m.item)),
        ...changed.filter((m) => m.text !== m.originalText),
      ],
    });
  }
  busy = false;
  message = "";
  tool: Tool = "replace";

  size = 16;
  color = "#193c89";
  zoom = 1;
  range = "";
  format = "pdf";
  constructor() {
    makeAutoObservable(this, {}, { autoBind: true, deep: false });
  }
  selectService(service: ServiceId) {
    this.service = service;
  }
  get page() {
    return this.state.pages[this.state.index];
  }
  get selection() {
    return selectPages(this.state.pages, this.range);
  }
  configure(
    settings: Partial<Pick<WorkshopStore, "tool" | "size" | "color" | "zoom" | "format" | "range">>,
  ) {
    if (settings.tool) this.replacement = null;
    Object.assign(this, settings);
    this.message = "";
  }
  go(index: number) {
    this.replacement = null;
    if (this.state.pages[index]) this.state = { ...this.state, index };
  }
  commit(pages: Sheet[], index = this.state.index) {
    this.replacement = null;
    if (this.page) this.past = [...this.past.slice(-49), this.state];
    this.future = [];
    if (pages.length !== this.state.pages.length) this.range = "";
    this.state = { pages, index };
    this.message = "";
  }
  append(sources: Source[], sheets: Sheet[]) {
    this.sources.push(...sources);
    this.commit([...this.state.pages, ...sheets], this.state.pages.length);
  }
  change(patch: Partial<Sheet>) {
    this.commit(
      this.state.pages.map((page, i) => (i === this.state.index ? { ...page, ...patch } : page)),
    );
  }
  add(mark: Mark) {
    if (this.page) this.change({ marks: [...this.page.marks, mark] });
  }
  move(delta: number) {
    const { pages, index } = this.state;
    if (!this.page || !pages[index + delta]) return;
    const next = pages.slice();
    next.splice(index, 1);
    next.splice(index + delta, 0, this.page);
    this.commit(next, index + delta);
  }
  duplicate() {
    if (!this.page) return;
    const next = this.state.pages.slice(),
      index = this.state.index + 1;
    next.splice(index, 0, { ...this.page });
    this.commit(next, index);
  }
  remove() {
    const { pages, index } = this.state;
    if (pages.length > 1)
      this.commit(
        pages.filter((_, i) => i !== index),
        Math.min(index, pages.length - 2),
      );
  }
  history(redo = false) {
    this.replacement = null;
    const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
    const state = from.at(-1);
    if (!state) return;
    this.past = redo ? [...to, this.state] : from.slice(0, -1);
    this.future = redo ? from.slice(0, -1) : [...to, this.state];
    this.state = state;
    this.range = "";
    this.message = "";
  }
  async perform(work: () => Promise<string>, failure: string) {
    if (this.busy) return;
    this.busy = true;
    this.message = "";
    try {
      const message = await work();
      runInAction(() => {
        this.message = message;
      });
    } catch {
      runInAction(() => {
        this.message = failure;
      });
    } finally {
      runInAction(() => {
        this.busy = false;
      });
    }
  }
  close() {
    this.replacement = null;
    for (const source of this.sources) void source.destroy();
    this.sources = [];
    this.past = [];
    this.future = [];
    this.state = empty();

    this.range = "";
    this.message = "";
    this.zoom = 1;
  }
}
