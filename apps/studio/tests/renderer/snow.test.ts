import assert from "node:assert/strict";
import { test } from "vitest";
import {
  freshSnow,
  MAX_DEPTH,
  settleSnow,
  snowHeight,
  sweepSnow,
} from "../../src/renderer/ui/holiday/snow.ts";

test("snow accumulates at the point of contact, including both ends, and stays below the cap", () => {
  for (const position of [0, 0.432, 1]) {
    const depth = freshSnow();
    const initial = snowHeight(depth, position);
    settleSnow(depth, position, 0.5);
    const first = snowHeight(depth, position);
    assert.ok(first > initial);
    for (let i = 0; i < 200; i++) settleSnow(depth, position, 1);
    assert.ok(snowHeight(depth, position) > first);
    assert.ok(depth.every((height) => height >= 0 && height <= MAX_DEPTH));
  }
});

test("a brush clears its entire path in either direction and fresh flakes fill it again", () => {
  const depth = freshSnow();
  const leftEdge = snowHeight(depth, 0);
  const scattered: number[] = [];
  sweepSnow(depth, 0.7, 0.4, 0.06, (x) => scattered.push(x));
  assert.ok(scattered.length > 0);
  assert.equal(snowHeight(depth, 0), leftEdge);
  assert.equal(snowHeight(depth, 0.5), 0);
  settleSnow(depth, 0.5, 1);
  assert.equal(snowHeight(depth, 0.5), 1);
  sweepSnow(depth, 0, 1, 0.01, () => undefined);
  assert.ok(depth.every((height) => height === 0));
});
