import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useStore } from "../../stores/useStore";
import type { Placement, Rect, Tool } from "./panelLayout";

const key = "ui.chat.panels";
const tool = z.enum(["files", "git", "browser", "context", "notes", "terminal"]);
const rect = z.object({
  left: z.number(),
  top: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});
const layout = z.object({
  placements: z
    .array(z.object({ tool, edge: z.enum(["float", "top", "right", "bottom", "left"]) }))
    .max(tool.options.length),
  sizes: z.record(z.string(), z.number().nonnegative()),
  floats: z.partialRecord(tool, rect),
  browser: z.number().positive(),
  terminal: z.number().positive(),
});

export function usePanelLayout() {
  const { ipc, chat } = useStore();
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [floats, setFloats] = useState<Partial<Record<Tool, Rect>>>({});
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const browser = chat.browserWidth,
    terminal = chat.terminal.height;
  const saved = useRef("");
  const pending = useRef<() => void>(() => {});
  useEffect(() => {
    let disposed = false;
    void ipc
      .call("settings.get", { key })
      .then((result) => {
        if (disposed) return;
        const parsed = layout.safeParse(result.value);
        if (!parsed.success) return;
        const value = parsed.data;
        if (new Set(value.placements.map((p) => p.tool)).size !== value.placements.length) return;
        setPlacements(value.placements);
        setFloats(value.floats);
        setSizes(value.sizes);
        chat.setBrowserWidth(value.browser);
        chat.terminal.setHeight(value.terminal);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!disposed) setReady(true);
      });
    return () => {
      disposed = true;
      pending.current();
    };
  }, [ipc, chat]);
  useEffect(() => {
    if (!ready) return;
    const value = { placements, floats, sizes, browser, terminal };
    const current = JSON.stringify(value);
    if (!saved.current) saved.current = current;
    pending.current = () => {
      if (saved.current === current) return;
      saved.current = current;
      void ipc.call("settings.set", { key, value }).catch(() => undefined);
    };
    const timer = window.setTimeout(pending.current, 300);
    return () => window.clearTimeout(timer);
  }, [placements, floats, sizes, browser, terminal, ipc, ready]);
  return { placements, setPlacements, floats, setFloats, sizes, setSizes };
}
