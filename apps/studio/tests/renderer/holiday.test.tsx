import assert from "node:assert/strict";
import { useContext, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { test, vi } from "vitest";
import { HolidayContext, HolidayProvider } from "../../src/renderer/ui/holiday/HolidayScene.tsx";
import type { Holiday, HolidayMode } from "../../src/renderer/app/holiday.ts";
import { FxContext, type FxLevels } from "../../src/renderer/ui/motion/fx.ts";

test("automatic decorations follow local midnight and stop watching the calendar when disabled", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 26, 23, 59, 59));
  const root = createRoot(document.createElement("div"));
  const observed: (Holiday | null)[] = [];
  function Probe() {
    const holiday = useContext(HolidayContext);
    useLayoutEffect(() => {
      observed.push(holiday);
    }, [holiday]);
    return null;
  }
  function show(mode: HolidayMode, effects: FxLevels["effects"]) {
    flushSync(() => {
      root.render(
        <FxContext value={{ effects, motion: "full" }}>
          <HolidayProvider setting={{ mode, choice: "halloween" }}>
            <Probe />
          </HolidayProvider>
        </FxContext>,
      );
    });
  }
  try {
    show("auto", "full");
    assert.deepEqual(observed, [null]);
    flushSync(() => vi.advanceTimersByTime(1000));
    assert.equal(observed.at(-1), "newYear");
    show("auto", "none");
    assert.equal(observed.at(-1), null);
    assert.equal(vi.getTimerCount(), 0);
    show("custom", "reduced");
    assert.equal(observed.at(-1), "halloween");
    show("none", "full");
    assert.equal(observed.at(-1), null);
  } finally {
    root.unmount();
    vi.useRealTimers();
  }
});
