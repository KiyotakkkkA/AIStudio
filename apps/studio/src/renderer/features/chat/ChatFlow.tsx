import { type RefObject, useEffect, useRef } from "react";
import { useFx } from "../../ui/motion/fx";
import type { Palette } from "../../app/palettes";

interface Point {
  x: number;
  y: number;
}

const duration = 1800;
const echoDelay = 310;

function pulseAt(elapsed: number) {
  const age = Math.min(1, Math.max(0, elapsed / duration));
  return {
    radius: 460 * age * (1.65 - 0.65 * age),
    power: (1 - Math.exp(-age * 24)) * (1 - age ** 2) ** 2,
  };
}

// Keep the glyphs fixed on the pixel grid. Only the light passing through them moves.
function glyphPattern(ctx: CanvasRenderingContext2D, palette: Palette, scale: number) {
  const tile = document.createElement("canvas");
  tile.width = Math.round(640 * scale);
  tile.height = Math.round(440 * scale);
  const pen = tile.getContext("2d");
  if (!pen) return null;
  pen.scale(tile.width / 640, tile.height / 440);
  pen.font = "9px monospace";
  const alphabet = "01:+=-x7v.{}*4o/8z#";
  let seed = 773;
  for (let y = 9; y < 440; y += 11) {
    for (let x = 1; x < 640; x += 8) {
      seed = (seed * 48271) % 2147483647;
      pen.fillStyle = seed % 5 ? palette.accent : palette.muted;
      pen.fillText(alphabet.charAt(seed % alphabet.length), x, y);
    }
  }
  return ctx.createPattern(tile, "repeat");
}

export default function ChatFlow({
  viewport,
  palette,
}: {
  viewport: RefObject<HTMLDivElement | null>;
  palette: Palette;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { motion, effects } = useFx();

  useEffect(() => {
    const canvas = ref.current;
    const area = viewport.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !area || !ctx) return;

    const animate = motion === "full";
    const mask = document.createElement("canvas");
    const field = mask.getContext("2d");
    if (!field) return;
    let pixels: ImageData;
    let pattern: CanvasPattern | null;
    let follower: Point | null = null;
    let pointer: Point | null = null;
    let cursor: Point | null = null;
    let strength = 0;
    let waves: (Point & { start: number })[] = [];
    let frame = 0;
    let last = 0;
    let width = 0;
    let height = 0;

    const position = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    };
    function move(event: PointerEvent) {
      pointer = position(event);
      follower ??= { ...pointer };
      cursor ??= { ...pointer };
    }
    function leave() {
      pointer = null;
    }
    function pulse(event: PointerEvent) {
      if (event.button !== 0) return;
      waves = [...waves.slice(-3), { ...position(event), start: performance.now() }];
    }

    const draw = (now: number) => {
      if (animate) frame = requestAnimationFrame(draw);
      const elapsed = now - last;
      if (last && elapsed < (pointer || waves.length ? 16 : 32)) return;
      last = now;
      const dt = Math.min(64, elapsed);
      const ease = 1 - Math.exp(-dt / 105);
      strength += ((pointer ? 1 : 0) - strength) * (1 - Math.exp(-dt / (pointer ? 220 : 480)));
      if (pointer && follower && cursor) {
        // Two damped stages ease into turns as well as stops.
        follower.x += (pointer.x - follower.x) * ease;
        follower.y += (pointer.y - follower.y) * ease;
        cursor.x += (follower.x - cursor.x) * ease;
        cursor.y += (follower.y - cursor.y) * ease;
      } else if (strength < 0.01) {
        strength = 0;
        follower = cursor = null;
      }

      waves = waves.filter((wave) => now - wave.start < duration + echoDelay);
      const pulses = waves.map(({ x, y, start }) => ({
        x,
        y,
        lead: pulseAt(now - start),
        echo: pulseAt(now - start - echoDelay),
      }));
      const time = now * 0.00023;
      const unit = Math.max(155, Math.min(width, height * 1.5) / 5);
      const contrast = (palette.mode === "dark" ? 0.5 : 0.34) * (effects === "full" ? 1 : 0.6);
      // Sample a warped wave field at half the glyph density, then interpolate it on the canvas.
      let index = 3;
      for (let row = 0; row < mask.height; row++) {
        const y = ((row + 0.5) * height) / mask.height;
        for (let col = 0; col < mask.width; col++) {
          const x = ((col + 0.5) * width) / mask.width;
          const dx = x - (cursor?.x ?? 0);
          const dy = y - (cursor?.y ?? 0);
          const pull = cursor ? strength * Math.exp(-(dx * dx + dy * dy) / 64000) : 0;
          let ripple = 0;
          for (const wave of pulses) {
            const distance = Math.hypot(x - wave.x, y - wave.y);
            const lead = wave.lead.power * Math.exp(-(((distance - wave.lead.radius) / 58) ** 2));
            const echo = wave.echo.power * Math.exp(-(((distance - wave.echo.radius) / 48) ** 2));
            // Blend successive beats without adding their full brightness on rapid clicks.
            ripple += (1 - ripple) * (lead + (1 - lead) * 0.58 * echo);
          }
          const u = (x - dy * pull * 0.95) / unit + time * 0.22;
          const v = (y + dx * pull * 0.95) / unit;
          const a = u + 0.52 * Math.sin(2.4 * v + time) + 0.23 * Math.cos(3 * u - v + time);
          const b =
            v + 0.45 * Math.cos(2 * u - time) + 0.19 * Math.sin(4 * v + u - time) + ripple * 0.32;
          const flow =
            Math.sin(3 * a + b) +
            Math.cos(3.8 * b - a + time) +
            0.42 * Math.sin(7 * a + 5 * b - time);
          const mist = Math.exp(-flow * flow * 1.6);
          const crest = Math.exp(-flow * flow * 18);
          pixels.data[index] =
            255 *
            contrast *
            (0.05 +
              0.42 * mist +
              0.46 * crest +
              (0.24 + 0.38 * mist) * pull +
              ripple * (1.12 + 0.38 * mist) * (1 - 0.35 * pull));
          index += 4;
        }
      }
      field.putImageData(pixels, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!pattern) return;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
    };

    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      pattern = glyphPattern(ctx, palette, scale);
      mask.width = Math.ceil(width / 16);
      mask.height = Math.ceil(height / 22);
      pixels = field.createImageData(mask.width, mask.height);
      last = 0;
      draw(animate ? performance.now() : 0);
    });
    resize.observe(canvas);
    if (animate) {
      area.addEventListener("pointermove", move);
      area.addEventListener("pointerleave", leave);
      area.addEventListener("pointerdown", pulse);
    }
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerleave", leave);
      area.removeEventListener("pointerdown", pulse);
    };
  }, [viewport, motion, effects, palette]);

  return effects === "none" ? null : (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
      style={{
        maskImage:
          "radial-gradient(ellipse 360px 160px at 50% 190px, transparent 64%, black 100%), linear-gradient(transparent, black 10%, black 84%, transparent)",
        maskComposite: "intersect",
      }}
    />
  );
}
