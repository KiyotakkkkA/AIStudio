const MIN_FRAME_MS = 12;

export function animationLoop(draw: (now: number) => void): () => void {
  let last = Number.NEGATIVE_INFINITY;
  let frame = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - last < MIN_FRAME_MS) return;
    last = now;
    draw(now);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
