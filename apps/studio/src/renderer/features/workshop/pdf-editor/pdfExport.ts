import { PDFDocument, degrees } from "pdf-lib";
import JSZip from "jszip";
import type { DocumentExportInput } from "@zvs/shared";
import type { Sheet, Source } from "../WorkshopStore";
import { raster } from "./pdfCanvas";

export const formats = [
  { value: "pdf", label: "PDF" },
  { value: "compress", label: "Сжатый PDF" },
  { value: "split", label: "Отдельные PDF в ZIP" },
  { value: "png", label: "PNG" },
  { value: "jpg", label: "JPEG" },
  { value: "txt", label: "Текст TXT" },
];
async function encode(canvas: HTMLCanvasElement, format: string, quality = 0.92) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, format === "jpg" ? "image/jpeg" : "image/png", quality),
  );
  if (!blob) throw Error("image encoding");
  return new Uint8Array(await blob.arrayBuffer());
}
export async function buildPdf(
  sheets: Sheet[],
  compress = false,
  documents = new Map<Source, PDFDocument>(),
) {
  const output = await PDFDocument.create();
  if (compress) {
    for (const sheet of sheets) {
      const { canvas, width, height } = await raster(sheet, 1.35);
      const image = await output.embedJpg(await encode(canvas, "jpg", 0.68));
      output.addPage([width, height]).drawImage(image, { width, height });
    }
  } else {
    const groups = new Map<Source, number[]>();
    sheets.forEach((sheet, index) => {
      if (sheet.marks.some((m) => m.tool === "replace")) return;
      const group = groups.get(sheet.source) ?? [];
      group.push(index);
      groups.set(sheet.source, group);
    });
    const copies = new Map<number, ReturnType<PDFDocument["addPage"]>>();
    for (const [source, indices] of groups) {
      const original = documents.get(source) ?? (await PDFDocument.load(source.bytes));
      documents.set(source, original);
      const pages = await output.copyPages(
        original,
        indices.map((i) => sheets[i]!.number - 1),
      );
      indices.forEach((index, i) => copies.set(index, pages[i]!));
    }
    for (const [i, sheet] of sheets.entries()) {
      const copy = copies.get(i);
      if (!copy) {
        const { canvas, width, height } = await raster(sheet, 2);
        const image = await output.embedPng(await encode(canvas, "png"));
        output.addPage([width, height]).drawImage(image, { width, height });
        continue;
      }
      const page = output.addPage(copy);
      const rotation = (page.getRotation().angle + sheet.rotation + 360) % 360;
      page.setRotation(degrees(rotation));
      if (!sheet.marks.length) continue;
      const { canvas } = await raster(sheet, 2, true);
      const overlay = await output.embedPng(await encode(canvas, "png"));
      const { x, y, width, height } = page.getCropBox();
      const sideways = rotation === 90 || rotation === 270;
      page.drawImage(overlay, {
        x: x + (rotation === 90 || rotation === 180 ? width : 0),
        y: y + (rotation === 180 || rotation === 270 ? height : 0),
        width: sideways ? height : width,
        height: sideways ? width : height,
        rotate: degrees(rotation),
      });
    }
  }
  return output.save({ useObjectStreams: true });
}

export async function exportPages(
  sheets: Sheet[],
  format: string,
): Promise<{ format: DocumentExportInput["format"]; bytes: Uint8Array | null }> {
  if (format === "pdf" || format === "compress")
    return { format: "pdf", bytes: await buildPdf(sheets, format === "compress") };
  if (format === "txt") {
    const parts: string[] = [];
    for (const sheet of sheets) {
      const page = await sheet.source.pdf.getPage(sheet.number);
      const content = await page.getTextContent();
      parts.push(
        content.items
          .map((item, index) =>
            "str" in item
              ? (sheet.marks.find((m) => m.item === index)?.text ?? item.str) +
                (item.hasEOL ? "\n" : "")
              : "",
          )
          .join(""),
        ...sheet.marks.filter((m) => m.tool === "text").map((m) => m.text),
      );
    }
    return { format: "txt", bytes: new TextEncoder().encode(parts.join("\n")) };
  }
  const zip = new JSZip(),
    documents = new Map<Source, PDFDocument>();
  let total = 0;
  for (const [i, sheet] of sheets.entries()) {
    const ext = format === "split" ? "pdf" : format === "jpg" ? "jpg" : "png";
    const bytes =
      ext === "pdf"
        ? await buildPdf([sheet], false, documents)
        : await encode((await raster(sheet, 2)).canvas, ext);
    if (ext !== "pdf" && sheets.length === 1) return { format: ext, bytes };
    total += bytes.length;
    if (total > maxBytes) return { format: "zip", bytes: null };
    zip.file(String(i + 1).padStart(4, "0") + "." + ext, bytes);
  }
  return { format: "zip", bytes: await zip.generateAsync({ type: "uint8array" }) };
}
export const maxBytes = 48 * 1024 * 1024;
export function base64(bytes: Uint8Array) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 24576)
    result += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
  return result;
}
