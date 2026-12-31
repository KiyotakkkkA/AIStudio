import { useEffect, useRef } from "react";
import { animationLoop } from "../motion/animationLoop";
import { freshSnow, settleSnow, snowHeight, sweepSnow } from "./snow";

type Flake = { x: number; y: number; vx: number; vy: number; size: number; kicked: boolean };
const HEIGHT = 64;

function startSnow(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const depth = freshSnow();
  const flakes: Flake[] = [];
  let width = 0;
  let previous = 0;
  let front = 0;
  let pointer: number | null = null;
  let lastBrush = 0;

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    if (
      width === canvas.clientWidth &&
      canvas.height === Math.round(HEIGHT * scale) &&
      canvas.width === Math.round(width * scale)
    )
      return;
    width = canvas.clientWidth;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(HEIGHT * scale);
    ctx.scale(scale, scale);
    const count = Math.ceil(width / 22);
    flakes.length = 0;
    for (let i = 0; i < count; i++) {
      flakes.push({
        x: Math.random(),
        y: Math.random() * HEIGHT,
        vx: 0,
        vy: 26 + Math.random() * 26,
        size: 0.7 + Math.random() * 1.35,
        kicked: false,
      });
    }
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  function scatter(x: number, y: number) {
    for (let i = 0; i < 3 && flakes.length < 320; i++) {
      flakes.push({
        x,
        y,
        vx: Math.random() * 105 - 46,
        vy: -(42 + Math.random() * 90),
        size: Math.random() * 1.6 + 0.55,
        kicked: true,
      });
    }
  }

  function brush(event: PointerEvent) {
    if (!width || event.pointerType === "touch") return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / width;
    if (rect.bottom - event.clientY > 23 || x < 0 || x > 1) {
      pointer = null;
      return;
    }
    sweepSnow(
      depth,
      event.timeStamp - lastBrush < 100 ? (pointer ?? x) : x,
      x,
      29 / width,
      scatter,
    );
    lastBrush = event.timeStamp;
    pointer = x;
  }
  const ledge = canvas.parentElement;
  ledge?.addEventListener("pointermove", brush);

  function ridge(offset: number, color: string) {
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT);
    const step = width / (depth.length - 1);
    for (let i = 0; i < depth.length; i++) {
      const height = depth[i] ?? 0;
      const next = depth[i + 1] ?? height;
      ctx.quadraticCurveTo(
        i * step,
        HEIGHT - height + offset,
        (i + 0.5) * step,
        HEIGHT - (height + next) / 2 + offset,
      );
    }
    ctx.lineTo(width, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  const stop = animationLoop((now) => {
    if (!width || now - previous < 30) return;
    const dt = Math.min(0.06, (now - previous) / 1000);
    previous = now;
    if (front > 0) {
      const next = Math.max(0, front - dt * 1.65);
      sweepSnow(depth, front, next, 0.014, scatter);
      front = next;
    }
    ctx.clearRect(0, 0, width, HEIGHT);
    ridge(0, "#edfbff");
    ridge(2, "#b2def4");
    ridge(5, "#8cbedc");
    ctx.fillStyle = "#e1f6ff";
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i];
      if (!f) continue;
      if (f.kicked) f.vy += 295 * dt;
      else f.vx = 13 * Math.sin(now * 0.0018 + i * 3.1);
      f.x += (f.vx * dt) / width;
      f.y -= f.vy * dt;
      if (f.y <= snowHeight(depth, f.x) || f.x < 0 || f.x > 1) {
        if (f.kicked) {
          flakes.splice(i, 1);
          continue;
        }
        if (f.x >= 0 && f.x <= 1) settleSnow(depth, f.x, f.size * 0.31);
        f.y = HEIGHT;
        f.x = Math.random();
      }
      ctx.globalAlpha = Math.max(0, Math.min(1, (HEIGHT - f.y) / 28)) * (f.kicked ? 0.95 : 0.66);
      ctx.beginPath();
      ctx.arc(width * f.x, HEIGHT - f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });

  return {
    gust() {
      front = 1;
    },
    dispose() {
      stop();
      observer.disconnect();
      ledge?.removeEventListener("pointermove", brush);
    },
  };
}

export default function Snowbank({ running }: { running: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const snow = useRef<ReturnType<typeof startSnow> | null>(null);
  const previous = useRef(running);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const scene = startSnow(canvas, ctx);
    snow.current = scene;
    return () => {
      scene.dispose();
      snow.current = null;
    };
  }, []);
  useEffect(() => {
    if (running && !previous.current) snow.current?.gust();
    previous.current = running;
  }, [running]);
  return (
    <canvas aria-hidden="true" ref={ref} className="holiday-snowbank" style={{ height: HEIGHT }} />
  );
}
