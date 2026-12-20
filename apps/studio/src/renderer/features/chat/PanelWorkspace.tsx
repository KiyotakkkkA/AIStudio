import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { mdiDragVertical } from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import { observer } from "mobx-react-lite";
import { useStore } from "../../stores/useStore";
import TerminalDock from "../terminal/TerminalDock";
import BrowserSurface from "../browser/BrowserSurface";
import { BROWSER_PANEL } from "../browser/browserCopy";
import GitPanel from "./git/GitPanel";
import ChatExplorer from "./explorer/ChatExplorer";
import NotesPanel from "./notes/NotesPanel";
import RunContext from "./RunContext";
import SidePanelFrame from "./SidePanelFrame";
import { PanelContext, type Command } from "./PanelControls";
import { clamp, panelLayout, type Tool, type Rect, type Placement } from "./panelLayout";

function drag(event: PointerEvent, move: (x: number, y: number) => void) {
  if (event.button !== 0) return;
  const handle = event.currentTarget;
  const x = event.clientX,
    y = event.clientY;
  handle.setPointerCapture(event.pointerId);
  const update = (next: Event) => {
    if (next instanceof window.PointerEvent) move(next.clientX - x, next.clientY - y);
  };
  handle.addEventListener("pointermove", update);
  handle.addEventListener(
    "lostpointercapture",
    () => handle.removeEventListener("pointermove", update),
    { once: true },
  );
}

function fit(rect: Rect, bounds: Rect) {
  const width = Math.min(bounds.width, Math.max(260, rect.width));
  const height = Math.min(bounds.height, Math.max(170, rect.height));
  return {
    width,
    height,
    left: clamp(rect.left, 0, bounds.width - width),
    top: clamp(rect.top, 0, bounds.height - height),
  };
}

function overlaps(a: Rect, b: Rect) {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

export default observer(function PanelWorkspace({ children }: { readonly children: ReactNode }) {
  const { chat, viewer, browserSettings } = useStore();
  const root = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [floats, setFloats] = useState<Partial<Record<Tool, Rect>>>({});
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [filled, setFilled] = useState<Tool | null>(null);
  const [menu, setMenu] = useState<Tool | null>(null);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () =>
      setBounds({ left: 0, top: 0, width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    return () => resize.disconnect();
  }, []);
  const tools: Tool[] = chat.openPanels.filter(
    (tool) => chat.isPanelShown(tool) && (tool !== "browser" || browserSettings.enabled),
  );
  if (chat.terminal.open) tools.push("terminal");
  const full = filled && tools.includes(filled) ? filled : null;
  const { boxes, dividers } = panelLayout(
    bounds,
    tools,
    placements,
    sizes,
    chat.browserWidth,
    chat.terminal.height,
  );
  const floating = placements
    .filter((p) => p.edge === "float" && tools.includes(p.tool))
    .map((p) => p.tool);
  for (const tool of floating) {
    const rect = floats[tool];
    if (rect) boxes.set(tool, fit(rect, bounds));
  }
  if (full) boxes.set(full, bounds);
  const browser = boxes.get("browser");
  const covered =
    browser &&
    !full &&
    floating.some((tool, index) => {
      const box = boxes.get(tool);
      return (
        box &&
        (floating.indexOf("browser") === -1 || index < floating.indexOf("browser")) &&
        overlaps(box, browser)
      );
    });

  function place(tool: Tool, command: Command) {
    setMenu(null);
    setFilled(command === "fill" && !full ? tool : null);
    if (command === "fill") return;
    if (command === "reset") {
      setPlacements([]);
      setSizes({});
      return;
    }
    const others = placements.filter((p) => p.tool !== tool);
    if (command === "float") {
      const offset = 32 + floating.length * 30;
      setFloats({
        ...floats,
        [tool]: {
          left: offset,
          top: offset + 30,
          width: tool === "browser" ? 680 : 390,
          height: bounds.height * 0.65,
        },
      });
    }
    setPlacements(command === "auto" ? others : [{ tool, edge: command }, ...others]);
  }

  function resize(id: string, value: number) {
    if (id === "terminal") chat.terminal.setHeight(value);
    else if (id === "browser") chat.setBrowserWidth(value);
    else setSizes((previous) => ({ ...previous, [id]: value }));
  }
  const content = {
    terminal: (
      <TerminalDock
        store={chat.terminal}
        available={chat.active !== null}
        background={chat.backgroundShells}
      />
    ),
    git: (
      <GitPanel
        key={JSON.stringify([chat.explorerOwner, chat.workingFolder, chat.workingFolderAccess])}
        store={chat}
        id={chat.explorerOwner}
        folder={chat.workingFolder}
      />
    ),
    files: <ChatExplorer store={chat} />,
    notes: <NotesPanel store={chat} />,
    context: <RunContext store={chat} />,
    browser: (
      <SidePanelFrame title={BROWSER_PANEL}>
        <BrowserSurface
          compact
          position={[bounds.width, browser?.left, browser?.top].join(",")}
          suspended={
            chat.folderRequest !== null ||
            viewer.expanded ||
            (menu !== null && tools.includes(menu)) ||
            Boolean(covered) ||
            (full !== null && full !== "browser") ||
            !bounds.width
          }
        />
      </SidePanelFrame>
    ),
  };
  return (
    <div ref={root} className="relative col-start-2 row-start-1 min-h-0 min-w-0">
      <div
        className="@container/reading absolute flex min-h-0 min-w-0"
        style={{ ...boxes.get("chat"), visibility: full ? "hidden" : "visible" }}
      >
        {children}
      </div>
      {!full &&
        dividers.map(({ box, id, vertical, min, max, value, reversed }) => {
          const change = (delta: number) =>
            resize(id, clamp(value + (reversed ? -delta : delta), min, max));
          return (
            <div
              key={id}
              role="separator"
              tabIndex={0}
              aria-label="Изменить размер панели"
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={Math.round(value)}
              aria-orientation={vertical ? "vertical" : "horizontal"}
              style={box}
              onPointerDown={(event) => drag(event, (x, y) => change(vertical ? x : y))}
              onKeyDown={(event) => {
                const step = vertical ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
                if (!step.includes(event.key)) return;
                event.preventDefault();
                change(event.key === step[0] ? -24 : 24);
              }}
              className={`group absolute z-10 flex touch-none items-center justify-center outline-none ${vertical ? "cursor-col-resize" : "cursor-row-resize"}`}
            >
              <span
                className={`rounded-full bg-main-700 group-hover:bg-accent-line group-focus-visible:bg-accent-line ${vertical ? "h-11 w-0.5" : "h-0.5 w-11"}`}
              />
            </div>
          );
        })}
      {tools.map((tool) => {
        const box = boxes.get(tool);
        if (!box) return null;
        const index = floating.indexOf(tool);
        const free = index >= 0 && !full;
        const edge = placements.find((p) => p.tool === tool)?.edge;
        const update = (rect: Rect) =>
          setFloats((previous) => ({ ...previous, [tool]: fit(rect, bounds) }));
        return (
          <PanelContext.Provider
            key={tool}
            value={{
              current: full === tool ? "fill" : (edge ?? "auto"),
              menu: (open) => setMenu(open ? tool : null),
              close: () => {
                setFilled(null);
                setMenu(null);
                if (tool === "terminal") chat.terminal.hide();
                else chat.closePanel(tool);
              },
              place: (command) => place(tool, command),
            }}
          >
            <div
              style={{
                ...box,
                zIndex: free ? 20 - index : 1,
                visibility: full && full !== tool ? "hidden" : "visible",
              }}
              className={`absolute flex overflow-hidden rounded-card border bg-main-900 ${free ? "border-accent-line shadow-pop [&_[data-panel-header]]:cursor-move [&_div[data-panel-header]]:pl-4" : "border-line"}`}
              onPointerDownCapture={(event) => {
                if (!free) return;
                if (index > 0)
                  setPlacements([
                    { tool, edge: "float" },
                    ...placements.filter((p) => p.tool !== tool),
                  ]);
                const target = event.target;
                if (
                  target instanceof Element &&
                  target.closest("[data-panel-header]") &&
                  !target.closest("button,input,[role=tab]")
                )
                  drag(event, (x, y) => update({ ...box, left: box.left + x, top: box.top + y }));
              }}
            >
              {free && (
                <span
                  data-panel-header
                  className="absolute top-1 left-0 z-10 flex h-8 w-3 touch-none items-center justify-center text-main-400"
                >
                  <Icon path={mdiDragVertical} size={14} />
                </span>
              )}
              {content[tool]}
              {free && (
                <div
                  className="absolute right-0 bottom-0 z-10 size-4 touch-none cursor-nwse-resize rounded-br-card border-r-2 border-b-2 border-accent-line"
                  onPointerDown={(event) =>
                    drag(event, (x, y) =>
                      update({
                        ...box,
                        width: Math.min(bounds.width - box.left, box.width + x),
                        height: Math.min(bounds.height - box.top, box.height + y),
                      }),
                    )
                  }
                />
              )}
            </div>
          </PanelContext.Provider>
        );
      })}
    </div>
  );
});
