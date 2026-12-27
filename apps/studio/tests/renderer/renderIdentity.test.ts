import { observable } from "mobx";
import { afterEach, expect, test, vi } from "vitest";
import { answerReplies } from "../../src/renderer/features/chat/thread/feedModel.ts";
import { keepUnchanged } from "../../src/renderer/stores/keepUnchanged.ts";
import { animationLoop } from "../../src/renderer/ui/motion/animationLoop.ts";

afterEach(() => vi.unstubAllGlobals());

test("a refreshed list keeps the objects whose content is the same", () => {
  const current = observable([
    { id: "a", tags: ["x"] },
    { id: "b", tags: ["y"] },
    { id: "gone", tags: [] },
  ]);
  const added = { id: "c", tags: [] as string[] };
  const changed = { id: "b", tags: ["y", "z"] };
  const next = keepUnchanged(current, [added, changed, { id: "a", tags: ["x"] }]);
  expect(next[0]).toBe(added);
  expect(next[1]).toBe(changed);
  expect(next[2]).toBe(current[0]);
  expect(next).toHaveLength(3);
});

test("a reply belongs to the answer right before it, across events", () => {
  const message = (id: string, role: "user" | "assistant" | "event") => ({
    id: id as never,
    role,
    content: id,
  });
  const replies = answerReplies([
    message("q1", "user"),
    message("a1", "assistant"),
    message("e1", "event"),
    message("q2", "user"),
    message("q3", "user"),
    message("a2", "assistant"),
    message("a3", "assistant"),
  ]);
  expect([...replies]).toEqual([["a1", "q2"]]);
});

test("an animation skips frames on a fast display and stops when cancelled", () => {
  let pending: FrameRequestCallback | null = null;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pending = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    pending = null;
  });
  const drawn: number[] = [];
  const stop = animationLoop((now) => drawn.push(now));
  for (const now of [0, 6, 12, 18, 24, 40]) pending!(now);
  expect(drawn).toEqual([0, 12, 24, 40]);
  stop();
  expect(pending).toBeNull();
});
