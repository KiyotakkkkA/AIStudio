// Native child webviews sit above the entire renderer, regardless of CSS z-index.
const overlays =
  '[data-browser-overlay], [aria-modal="true"], [role="menu"], [role="dialog"], [role="tooltip"], .shadow-pop:not([data-chat-panel]), .zvs-blur-surface';

export function observeBrowserOverlays(panel: HTMLElement, onChange: (rects: DOMRect[]) => void) {
  const active = new Set<Element>();
  let previousCoverage: string | undefined;
  const check = (force = false) => {
    const rects: DOMRect[] = [];
    const area = panel.getBoundingClientRect();
    for (const overlay of active) {
      const rect = overlay.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(overlay).visibility === "hidden")
        continue;
      const x = Math.max(area.left, rect.left);
      const y = Math.max(area.top, rect.top);
      const width = Math.min(area.right, rect.right) - x;
      const height = Math.min(area.bottom, rect.bottom) - y;
      if (width > 0 && height > 0) rects.push(new DOMRect(x, y, width, height));
      if (rects.length === 32) break;
    }
    const next = JSON.stringify(rects);
    if (force || next !== previousCoverage) onChange(rects);
    previousCoverage = next;
  };
  const update = () => check(true);
  const resize = new ResizeObserver((entries) =>
    check(entries.some((entry) => entry.target === panel)),
  );
  resize.observe(panel);
  const collect = (node: Node) => {
    if (!(node instanceof Element)) return;
    const add = (element: Element) => {
      if (active.has(element) || element.contains(panel) || panel.contains(element)) return;
      active.add(element);
      resize.observe(element);
    };
    if (node.matches(overlays)) add(node);
    node.querySelectorAll(overlays).forEach(add);
  };
  const mutations = new MutationObserver((records) => {
    let changed = false;
    for (const overlay of active) {
      if (!overlay.isConnected || !overlay.matches(overlays)) {
        resize.unobserve(overlay);
        active.delete(overlay);
        changed = true;
      }
    }
    const previous = active.size;
    for (const record of records) {
      record.addedNodes.forEach(collect);
      if (record.type !== "attributes" || !(record.target instanceof Element)) continue;
      if (active.has(record.target)) changed = true;
      else if (record.attributeName !== "style" && record.target.matches(overlays))
        collect(record.target);
    }
    if (changed || previous !== active.size) check();
  });
  collect(document.body);
  mutations.observe(document.body, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-browser-overlay", "aria-modal", "role", "hidden", "style", "class"],
  });
  window.addEventListener("resize", update);
  const settle = () => {
    if (active.size) check();
  };
  document.addEventListener("animationend", settle);
  document.addEventListener("transitionend", settle);
  check();
  const disconnect = () => {
    window.removeEventListener("resize", update);
    document.removeEventListener("animationend", settle);
    document.removeEventListener("transitionend", settle);
    resize.disconnect();
    mutations.disconnect();
  };
  return { update, disconnect };
}
