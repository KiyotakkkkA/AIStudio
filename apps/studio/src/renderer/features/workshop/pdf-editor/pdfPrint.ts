import { raster } from "./pdfCanvas";
import type { Sheet } from "../WorkshopStore";

export async function printPages(sheets: Sheet[], render = raster) {
  const container = document.createElement("div");
  container.className = "pdf-print";
  container.setAttribute("aria-hidden", "true");
  const urls: string[] = [];
  const cleanup = () => {
    window.removeEventListener("afterprint", cleanup);
    container.remove();
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
  try {
    for (const sheet of sheets) {
      const { canvas, width, height } = await render(sheet, 2);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      canvas.width = canvas.height = 0;
      if (!blob) throw Error("PDF print image");
      const image = new Image();
      const url = URL.createObjectURL(blob);
      urls.push(url);
      image.src = url;
      image.className = width > height ? "pdf-landscape" : "pdf-portrait";
      container.append(image);
      await image.decode();
    }
    document.body.append(container);
    window.addEventListener("afterprint", cleanup);
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
