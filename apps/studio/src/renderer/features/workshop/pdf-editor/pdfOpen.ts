import type { IpcClient } from "@zvs/ipc";
import type { ArtifactId, Contract, DocumentRef } from "@zvs/shared";
import { decodeBase64 } from "../../../viewer/viewerModel";
import type WorkshopStore from "../WorkshopStore";
import type { Sheet, Source } from "../WorkshopStore";

const PDF_OPEN_FAILED =
  "Не удалось открыть PDF. Проверьте доступ к файлу, его целостность и защиту паролем.";

export function openFiles(store: WorkshopStore, ipc: IpcClient<Contract>) {
  return store.perform(async () => {
    const refs = await ipc.call("documents.pickPdf", undefined);
    return importPdfs(store, ipc, refs);
  }, PDF_OPEN_FAILED);
}

export function openPdfArtifact(
  store: WorkshopStore,
  ipc: IpcClient<Contract>,
  artifactId: ArtifactId,
) {
  return store.perform(
    () => importPdfs(store, ipc, [{ source: "artifact", artifactId }]),
    PDF_OPEN_FAILED,
  );
}

async function importPdfs(
  store: WorkshopStore,
  ipc: IpcClient<Contract>,
  refs: readonly DocumentRef[],
) {
  if (!refs.length) return "";
  const sources: Source[] = [],
    sheets: Sheet[] = [];
  let total = store.sources.reduce((sum, f) => sum + f.bytes.byteLength, 0);
  let committed = false;
  try {
    for (const ref of refs) {
      const file = await ipc.call("documents.open", ref);
      let bytes: Uint8Array;
      try {
        if (file.kind !== "pdf") return "Выберите документ PDF.";
        total += file.sizeBytes;
        if (total > 48 * 1024 * 1024) return "Общий размер файлов превышает 48 МБ.";
        bytes = new Uint8Array(file.sizeBytes);
        for (let index = 0; index < file.partCount; index++) {
          const part = await ipc.call("documents.page", { id: file.id, index });
          if (part.content !== "bytes") throw Error("unexpected PDF part");
          bytes.set(decodeBase64(part.data), part.offset);
        }
      } finally {
        await ipc.call("documents.close", { id: file.id });
      }
      const { pdfLibrary } = await import("../../../viewer/pdf");
      const loading = pdfLibrary().getDocument({
        data: bytes.slice(),
        useSystemFonts: true,
        fontExtraProperties: true,
      });
      const pdf = await loading.promise.catch(async (error: unknown) => {
        await loading.destroy();
        throw error;
      });
      const source = { name: file.name, bytes, pdf, destroy: () => loading.destroy() };
      sources.push(source);
      for (let number = 1; number <= pdf.numPages; number++)
        sheets.push({ source, number, marks: [], rotation: 0 });
    }

    store.append(sources, sheets);
    committed = true;
    return "";
  } finally {
    if (!committed) for (const s of sources) void s.destroy();
  }
}
