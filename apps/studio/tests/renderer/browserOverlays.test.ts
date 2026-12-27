import { afterEach, expect, it, vi } from "vitest";
import { observeBrowserOverlays } from "../../src/renderer/features/browser/browserOverlays";

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("clips only the intersecting parts of stacked popups and restores each area on close", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  function box(left: number) {
    const element = document.createElement("div");
    element.getBoundingClientRect = () => new DOMRect(left, 0, 100, 100);
    return element;
  }
  const frame = box(100);
  frame.className = "shadow-pop";
  const panel = box(100);
  frame.append(panel);
  document.body.append(frame);
  const changes: DOMRect[][] = [];
  const observer = observeBrowserOverlays(panel, (rects) => changes.push(rects));
  try {
    const menu = box(0);
    menu.role = "menu";
    const behind = box(100);
    behind.dataset.chatPanel = "notes";
    behind.className = "shadow-pop";
    document.body.append(menu, behind);
    await Promise.resolve();
    expect(changes).toEqual([[]]);
    const palette = box(50);
    palette.className = "shadow-pop";
    document.body.append(palette);
    await Promise.resolve();
    expect(changes.at(-1)).toMatchObject([{ x: 100, y: 0, width: 50, height: 100 }]);
    const tooltip = box(180);
    tooltip.role = "tooltip";
    document.body.append(tooltip);
    await Promise.resolve();
    expect(changes.at(-1)).toHaveLength(2);
    palette.remove();
    await Promise.resolve();
    expect(changes.at(-1)).toMatchObject([{ x: 180, width: 20 }]);
    tooltip.remove();
    await Promise.resolve();
    expect(changes.at(-1)).toEqual([]);
    behind.dataset.browserOverlay = "true";
    await Promise.resolve();
    expect(changes.at(-1)).toMatchObject([{ x: 100, width: 100 }]);
    delete behind.dataset.browserOverlay;
    await Promise.resolve();
    expect(changes.at(-1)).toEqual([]);
  } finally {
    observer.disconnect();
  }
});
