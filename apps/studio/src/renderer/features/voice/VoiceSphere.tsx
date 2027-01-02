import { useEffect, useRef } from "react";
import { observer } from "mobx-react-lite";
import { useFx } from "../../ui/motion/fx";
import type VoiceSession from "./VoiceSession";

export default observer(function VoiceSphere({ session }: { readonly session: VoiceSession }) {
  const { level, phase } = session;
  const ref = useRef<HTMLCanvasElement>(null);
  const amplitude = useRef(0);
  const { motion, effects } = useFx();
  useEffect(() => {
    amplitude.current = level;
  }, [level]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const scale = Math.min(2, window.devicePixelRatio);
    canvas.width = 260 * scale;
    canvas.height = 240 * scale;
    ctx.setTransform(scale, 0, 0, scale, 130 * scale, 120 * scale);
    let frame = 0,
      last = -100,
      volume = 0;
    function render(now: number) {
      if (!ctx || !canvas) return;
      if (motion === "full") frame = requestAnimationFrame(render);
      if (document.hidden || now - last < 33) return;
      last = now;
      const t = motion === "full" ? now * (phase === "waiting" ? 0.0016 : 0.0006) : 0;
      const selected = amplitude.current;
      volume += (selected - volume) * 0.3;
      const power = motion === "full" ? volume : 0;
      ctx.clearRect(-130, -120, 260, 240);
      const style = getComputedStyle(canvas);
      const accent = style.color;
      const ink = style.getPropertyValue("--zvs-main-100").trim() || accent;
      if (effects === "full") {
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 119);
        glow.addColorStop(0, "transparent");
        glow.addColorStop(0.66, accent);
        glow.addColorStop(1, "transparent");
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = glow;
        ctx.fillRect(-125, -120, 250, 240);
      }
      const rows = effects === "full" ? 78 : 48;
      for (let i = 1; i < rows; i++) {
        const lat = (i / rows - 0.5) * Math.PI,
          y = Math.sin(lat),
          a = Math.cos(lat);
        const count = Math.floor(2.3 * rows * a);
        ctx.fillStyle = effects !== "none" && i % 7 === 0 ? ink : accent;
        for (let j = 0; j < count; j++) {
          const l = (2 * Math.PI * j) / count + t * 0.38;
          const x = Math.cos(l) * a,
            z = Math.sin(l) * a;
          const r =
            82 +
            power * 11 +
            (5 + power * 7) * a * Math.sin(3 * l + lat * 5 + t * 1.7) +
            a * 3 * Math.sin(lat * 11 - t * 2 + l * 2);
          const h = y + (0.13 + power * 0.08) * a * Math.sin(4 * x + 2 * y + t * 2 + z * 2);
          const depth = z * 0.9 - h * 0.43,
            edge = (1 - Math.abs(depth)) ** 4;
          const size = (effects === "full" ? 0.95 : 1.3) + 0.45 * depth + 0.6 * edge;
          ctx.globalAlpha = Math.min(1, 0.41 + 0.27 * depth + edge * 0.58);
          ctx.fillRect(r * x, r * (h * 0.9 + z * 0.43), size, size);
        }
      }
    }
    render(0);
    return () => cancelAnimationFrame(frame);
  }, [motion, effects, phase]);
  return (
    <canvas ref={ref} aria-hidden className="aspect-[13/12] h-full max-w-full text-accent-medium" />
  );
});
