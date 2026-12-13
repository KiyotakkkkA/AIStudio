export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 10;

export function stepZoom(zoom: number, direction: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom + Math.sign(direction) * 0.25));
}

export function anchorOffset(pointer: number, origin: number, size: number) {
  return Math.max(0, Math.min(1, (pointer - origin) / size));
}

export function scrollDelta(pointer: number, offset: number, origin: number, size: number) {
  return origin + offset * size - pointer;
}

type Bounds = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
export function visibleCrop(page: Bounds, area: Bounds, density: number) {
  const margin = 128;
  const left = Math.max(0, Math.floor(area.left - page.left - margin));
  const top = Math.max(0, Math.floor(area.top - page.top - margin));
  const width = Math.min(page.right - page.left, Math.ceil(area.right - page.left + margin)) - left;
  const height = Math.min(page.bottom - page.top, Math.ceil(area.bottom - page.top + margin)) - top;
  if (width <= 0 || height <= 0) return null;
  const ratio = Math.min(
    density,
    8192 / Math.max(width, height),
    Math.sqrt(12000000 / (width * height)),
  );
  return { left, top, width, height, ratio };
}
