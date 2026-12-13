import { printPages } from "../../src/renderer/features/workshop/pdf-editor/pdfPrint.ts";
import {
  sourceStyles,
  encodeGlyphs,
  replacementLayout,
} from "../../src/renderer/features/workshop/pdf-editor/pdfFonts.ts";
import {
  stepZoom,
  visibleCrop,
  anchorOffset,
  scrollDelta,
} from "../../src/renderer/features/workshop/pdf-editor/pdfZoom.ts";
import {
  textRuns,
  textBox,
  historyShortcut,
} from "../../src/renderer/features/workshop/pdf-editor/pdfText.ts";
import { readSelection } from "../../src/renderer/features/workshop/pdf-editor/pdfSelection.ts";
import { test, expect, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import WorkshopStore, {
  selectPages,
  type Source,
  type Sheet,
} from "../../src/renderer/features/workshop/WorkshopStore.ts";
import {
  base64,
  buildPdf,
  exportPages,
} from "../../src/renderer/features/workshop/pdf-editor/pdfExport.ts";

async function sheets(widths: number[]) {
  const doc = await PDFDocument.create();
  for (const width of widths) doc.addPage([width, 500]);
  const source = {
    name: "test.pdf",
    bytes: await doc.save(),
    pdf: {} as Source["pdf"],
    destroy: vi.fn(async () => {}),
  };
  return widths.map((_, index): Sheet => ({ source, number: index + 1, rotation: 0, marks: [] }));
}
test("ordered ranges reject partial and out of bounds selections", async () => {
  const pages = await sheets([100, 200, 300]);
  expect(selectPages(pages, "3, 1–2, 2")).toEqual([pages[2], pages[0], pages[1]]);
  for (const invalid of ["0", "2-1", "1,4", "1,", "x"])
    expect(selectPages(pages, invalid)).toEqual([]);
});
test("page operations and history preserve source identity and independent copies", async () => {
  const pages = await sheets([100, 200]);
  const store = new WorkshopStore();
  store.append([pages[0]!.source], pages);
  store.duplicate();
  store.change({ rotation: 90 });
  store.move(1);
  expect(store.state.pages.map((s) => s.rotation)).toEqual([0, 0, 90]);
  store.remove();
  store.history();
  expect(store.page?.rotation).toBe(90);
  store.history(true);
  expect(store.state.pages).toHaveLength(2);
  store.close();
  expect(pages[0]!.source.destroy).toHaveBeenCalledOnce();
});
test("PDF roundtrip preserves merged page order, duplicates and rotation", async () => {
  const [a, b] = await sheets([100, 200]),
    [c] = await sheets([300]);
  const order = [b!, c!, a!, { ...b!, rotation: 90 }];
  const pdf = await PDFDocument.load(await buildPdf(order));
  expect(pdf.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([
    [200, 0],
    [300, 0],
    [100, 0],
    [200, 90],
  ]);
  const split = await exportPages(order, "split");
  const zip = await JSZip.loadAsync(split.bytes!);
  expect(Object.keys(zip.files)).toHaveLength(4);
  const single = await PDFDocument.load(await zip.file("0004.pdf")!.async("uint8array"));
  expect(single.getPageCount()).toBe(1);
  expect(single.getPage(0).getRotation().angle).toBe(90);
});
test("base64 chunks round trip", () => {
  const bytes = new Uint8Array(50001).fill(255);
  expect(atob(base64(bytes))).toBe("ÿ".repeat(bytes.length));
});

test("replacement tracks the selected run and is reversible in text export", async () => {
  const [sheet] = await sheets([200]);
  if (!sheet) throw Error("missing sheet");
  sheet.source.pdf = {
    getPage: async () => ({
      userUnit: 1,
      rotate: 0,
      getViewport: () => ({ convertToViewportPoint: (x: number, y: number) => [x, y] }),
      getTextContent: async () => ({
        items: [{ str: "A", transform: [12, 0, 0, 12, 20, 40], width: 20 }],
      }),
    }),
  } as unknown as Source["pdf"];
  const store = new WorkshopStore();
  store.append([sheet.source], [sheet]);
  const page = await sheet.source.pdf.getPage(1);
  const [run] = textRuns(sheet, page, await page.getTextContent());
  expect(textBox(run!, 2)).toMatchObject({ left: 40, width: 40 });
  store.selectText(run!);
  expect(store.replacement?.text).toBe("A");
  store.applyText();
  expect(store.past).toHaveLength(0);
  expect(store.page?.marks).toHaveLength(0);
  store.selectText(run!);
  store.selectText({ ...store.replacement!, text: "B" });
  store.applyText();
  const read = async () =>
    new TextDecoder().decode((await exportPages(store.selection, "txt")).bytes!);
  expect(await read()).toBe("B");
  store.selectText(run!);
  store.applyText();
  expect(store.page?.marks).toHaveLength(0);
  store.history();
  expect(await read()).toBe("B");
  store.history();
  expect(await read()).toBe("A");
});

test("history shortcuts respect Cyrillic layouts and native input history", () => {
  const key = (code: string, shiftKey = false) =>
    new KeyboardEvent("keydown", { ctrlKey: true, code, key: "я", shiftKey });
  expect(historyShortcut(key("KeyZ"))).toBe("undo");
  expect(historyShortcut(key("KeyY"))).toBe("redo");
  expect(historyShortcut(key("KeyZ", true))).toBe("redo");
  expect(historyShortcut(new KeyboardEvent("keydown", { code: "KeyZ" }))).toBeNull();
  const input = document.createElement("input");
  const event = key("KeyZ");
  input.dispatchEvent(event);
  expect(historyShortcut(event)).toBeNull();
});
test("floating insert applies once and preserves existing annotations on undo and redo", async () => {
  const pages = await sheets([200]);
  const store = new WorkshopStore();
  store.append([pages[0]!.source], pages);
  const style = { points: [{ x: 2, y: 8 }], rotation: 0, color: "#000000", size: 12 };
  store.add({ ...style, tool: "pen", text: "" });
  store.selectText({ ...style, tool: "text", text: "A" });
  store.applyText();
  expect(store.replacement).toBeNull();
  expect(store.page?.marks.map((m) => m.tool)).toEqual(["pen", "text"]);
  store.history();
  expect(store.page?.marks.map((m) => m.tool)).toEqual(["pen"]);
  store.history(true);
  expect(store.page?.marks.at(-1)?.text).toBe("A");
  store.selectText({ ...style, tool: "text", text: "B" });
  store.selectText(null);
  expect(store.page?.marks).toHaveLength(2);
});

test("selection menu targets only selected glyphs and commits several fragments as one edit", async () => {
  const pages = await sheets([200]);
  const store = new WorkshopStore();
  store.append([pages[0]!.source], pages);
  const root = document.createElement("div");
  root.innerHTML = "<span>first word</span><span>end here</span>";
  document.body.append(root);
  const [a, b] = Array.from(root.querySelectorAll("span"));
  const runs = new WeakMap<
    Element,
    import("../../src/renderer/features/workshop/WorkshopStore.ts").Mark
  >();
  for (const [item, node] of [a!, b!].entries()) {
    const text = node.textContent;
    runs.set(node, {
      item,
      tool: "replace",
      text,
      originalText: text,
      color: "#000",
      size: 12,
      rotation: 0,
      points: [
        { x: 0, y: 12 },
        { x: 100, y: 12 },
      ],
    });
  }
  const range = document.createRange();
  range.setStart(a!.firstChild!, 6);
  range.setEnd(b!.firstChild!, 3);
  const selected = window.getSelection()!;
  selected.removeAllRanges();
  selected.addRange(range);
  Object.defineProperty(selected.getRangeAt(0), "getClientRects", {
    value: () => [new DOMRect(10, 20, 40, 10), new DOMRect(0, 35, 30, 10)],
  });
  try {
    expect(readSelection(root, runs, 2, 0, { x: 60, y: 25 })).toBeNull();
    const picked = readSelection(root, runs, 2, 0, { x: 16, y: 21 })!;
    expect(picked.highlights[0]?.points).toEqual([
      { x: 5, y: 10 },
      { x: 25, y: 15 },
    ]);
    expect(picked.fragments.map((part) => part.text)).toEqual(["word", "end"]);
    store.editSelection(picked);
    expect(store.replacement?.text).toBe("word\nend");
    store.updateText("one\ntwo");
    store.applyText();
    expect(store.page?.marks.map((m) => m.text)).toEqual(["first one", "two here"]);
    store.history();
    expect(store.page?.marks).toEqual([]);
    selected.removeAllRanges();
    expect(readSelection(root, runs, 2, 0, null)).toBeNull();
  } finally {
    selected.removeAllRanges();
    root.remove();
  }
});
test("wheel and toolbar share bounds and zoom keeps the same page coordinate under the pointer", () => {
  expect(stepZoom(1, 1)).toBe(1.25);
  expect(stepZoom(0.25, -1)).toBe(0.25);
  expect(stepZoom(3, 1)).toBe(3.25);
  expect(stepZoom(9.75, 1)).toBe(10);
  expect(stepZoom(10, 1)).toBe(10);
  const relative = anchorOffset(350, -150, 1000);
  expect(relative).toBe(0.5);
  expect(scrollDelta(350, relative, -150, 1250)).toBe(125);
  expect(anchorOffset(40, 100, 200)).toBe(0);
});

test("high zoom renders a bounded visible crop with overscan", () => {
  const page = { left: -5000, top: -1200, right: 13000, bottom: 6200 };
  const crop = visibleCrop(page, { left: 0, top: 0, right: 2000, bottom: 1000 }, 1);
  expect(crop).toEqual({ left: 4872, top: 1072, width: 2256, height: 1256, ratio: 1 });
  const wide = visibleCrop(page, { left: 0, top: 0, right: 5000, bottom: 3200 }, 2)!;
  expect(wide.width * wide.height * wide.ratio ** 2).toBeLessThanOrEqual(12000001);
  expect(visibleCrop(page, { left: 14000, top: 0, right: 15000, bottom: 900 }, 1)).toBeNull();
});

test("replacement uses the original subset glyphs, style, color and baseline and stops before adjacent text", async () => {
  const [sheet] = await sheets([240]);
  const page = {
    userUnit: 1,
    rotate: 0,
    commonObjs: {
      has: () => true,
      get: () => ({
        loadedName: "g_1",
        name: "ABCDEF+Example-BoldItalic",
        bold: true,
        italic: true,
      }),
    },
    getViewport: () => ({ width: 240, convertToViewportPoint: (x: number, y: number) => [x, y] }),
  } as unknown as Awaited<ReturnType<Source["pdf"]["getPage"]>>;
  const content = {
    items: [20, 68].map((x) => ({
      str: "АБ",
      fontName: "g_1",
      transform: [12, 0, 0, 12, x, 40],
      width: 24,
    })),
    styles: {},
  } as unknown as Awaited<ReturnType<typeof page.getTextContent>>;
  const ops = {
    save: 10,
    restore: 11,
    setFont: 37,
    showText: 44,
    setFillRGBColor: 59,
    paintFormXObjectBegin: 74,
    paintFormXObjectEnd: 75,
  };
  const glyphs = [
    { unicode: "А", fontChar: "\ue001" },
    { unicode: "Б", fontChar: "\ue002" },
  ];
  const styles = sourceStyles(
    page,
    content,
    {
      fnArray: [37, 10, 59, 44, 11, 44],
      argsArray: [["g_1", 12], null, ["#006688"], [glyphs], null, [glyphs]],
    },
    ops,
  );
  const [a, b] = textRuns(sheet!, page, content, styles);
  expect(a?.color).toBe("#006688");
  expect(b?.color).toBe("#000000");
  expect(a?.style).toMatchObject({ weight: 700, italic: true, limit: 47 });
  expect(a?.points[0]).toEqual({ x: 20, y: 40 });
  expect(encodeGlyphs("БАВ", a!.style!)).toBe("\ue002\ue001В");
  const ctx = {
    measureText: (text: string) => ({ width: text.length * 12 }),
  } as unknown as CanvasRenderingContext2D;
  expect(replacementLayout(ctx, { ...a!, text: "АБА" }).width).toBe(36);
  expect(replacementLayout(ctx, { ...a!, text: "АБАБА" }).width).toBe(47);
  expect(ctx.font).toContain('italic 700 12px "g_1"');
});

test("printing includes every edited page in order and releases images after printing", async () => {
  const pages = await sheets([200, 400]);
  pages[1]!.rotation = 90;
  const ordered = [pages[1]!, pages[0]!];
  const release = vi.fn();
  let counter = 0;
  const originalURL = URL;
  class PrintURL extends originalURL {
    static override createObjectURL() {
      return "blob:" + String(++counter);
    }
    static override revokeObjectURL = release;
  }
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  vi.stubGlobal("URL", PrintURL);
  vi.stubGlobal("Image", function () {
    const image = document.createElement("img");
    image.decode = async () => {};
    return image;
  });
  const render = vi.fn(async (sheet: Sheet) => {
    const canvas = document.createElement("canvas");
    canvas.toBlob = (cb) => cb(new Blob());
    return {
      canvas,
      width: sheet.rotation === 90 ? 400 : 200,
      height: 300,
      rotation: sheet.rotation,
      scale: 2,
    };
  });
  try {
    await printPages(ordered, render);
    expect(render.mock.calls.map(([page]) => page.number)).toEqual([2, 1]);
    expect(print).toHaveBeenCalledOnce();
    const images = document.querySelectorAll(".pdf-print img");
    expect(Array.from(images, (img) => img.className)).toEqual(["pdf-landscape", "pdf-portrait"]);
    window.dispatchEvent(new Event("afterprint"));
    expect(document.querySelector(".pdf-print")).toBeNull();
    expect(release).toHaveBeenCalledTimes(2);
  } finally {
    window.dispatchEvent(new Event("afterprint"));
    vi.unstubAllGlobals();
    print.mockRestore();
  }
});
