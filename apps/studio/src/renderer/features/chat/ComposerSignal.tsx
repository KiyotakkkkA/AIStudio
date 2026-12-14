import { useEffect, useId, useRef } from "react";
import { useFx } from "../../ui/motion/fx";

const radius = 18;
const samplesPerBand = 6;

// Cache the normals along the rounded edge until the composer resizes.
function outline(rect: SVGRectElement) {
  const length = rect.getTotalLength();
  const count = Math.ceil(length / 4);
  const cycles = Math.max(1, Math.round(length / 185));
  const { width, height } = rect.getBBox();
  return Array.from({ length: count }, (_, i) => {
    const { x, y } = rect.getPointAtLength((i * length) / count);
    const nx = (x - Math.max(radius, Math.min(x, width - radius))) / radius;
    const ny = (y - Math.max(radius, Math.min(y, height - radius))) / radius;
    const phase = (2 * Math.PI * i) / count;
    return { x, y, nx, ny, phase, angle: phase * cycles };
  });
}

export default function ComposerSignal() {
  const id = useId();
  const rect = useRef<SVGRectElement>(null);
  const front = useRef<SVGPathElement>(null);
  const back = useRef<SVGPathElement>(null);
  const lights = useRef<SVGGElement>(null);
  const { motion, effects } = useFx();
  const animate = motion === "full" && typeof ResizeObserver !== "undefined";

  useEffect(() => {
    const edge = rect.current;
    const first = front.current;
    const second = back.current;
    const glow = lights.current;
    if (!animate || !edge || !first || !second) return;
    let frame = 0;
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      const points = outline(edge);
      if (!points.length) return;
      const draw = (now: number) => {
        const t = now * 0.001;
        let a = "M";
        let b = "M";
        for (const { x, y, nx, ny, phase, angle } of points) {
          const lead = 1.4 * Math.sin(angle - t * 4.2);
          const echo = Math.sin(angle + phase + t * 2.8);
          a += `${(x + nx * lead).toFixed(2)},${(y + ny * lead).toFixed(2)} `;
          b += `${(x + nx * echo).toFixed(2)},${(y + ny * echo).toFixed(2)} `;
        }
        first.setAttribute("d", a + "Z");
        second.setAttribute("d", b + "Z");
        // Overlapping radial fades blend along the perimeter, including through corners.
        if (glow) {
          for (let i = 0; i < glow.children.length; i++) {
            const side = Math.floor(i / samplesPerBand) / 2;
            const index = ((t / 9 + side + (i % samplesPerBand) * 0.019) % 1) * points.length;
            const base = Math.floor(index);
            const from = points[base]!;
            const to = points[(base + 1) % points.length]!;
            const x = from.x + (to.x - from.x) * (index - base);
            const y = from.y + (to.y - from.y) * (index - base);
            glow.children[i]?.setAttribute("transform", `translate(${x} ${y})`);
          }
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    });
    resize.observe(edge);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [animate, effects]);

  return (
    <span aria-hidden="true" data-composer-signal="" className="zvs-composer-light">
      <svg width="100%" height="100%" style={{ display: "block", overflow: "visible" }} fill="none">
        <rect
          ref={rect}
          width="100%"
          height="100%"
          rx={radius}
          stroke="currentColor"
          opacity={animate ? 0.08 : 0.35}
        />
        {animate && effects !== "none" && (
          <>
            <defs>
              <mask id={id} maskUnits="userSpaceOnUse" x="-20%" y="-30%" width="140%" height="160%">
                <rect
                  width="100%"
                  height="100%"
                  rx={radius}
                  stroke="white"
                  strokeWidth="9"
                  style={{ filter: "blur(4px)" }}
                />
                <rect width="100%" height="100%" rx={radius} fill="black" />
              </mask>
              <radialGradient id={`${id}-glow`}>
                <stop stopColor="currentColor" stopOpacity="0.9" />
                <stop offset="0.5" stopColor="currentColor" stopOpacity="0.38" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g ref={lights} mask={`url(#${id})`} opacity={effects === "full" ? 0.78 : 0.4}>
              {Array.from({ length: 2 * samplesPerBand }, (_, i) => (
                <circle key={i} transform="translate(-100 -100)" r="86" fill={`url(#${id}-glow)`} />
              ))}
            </g>
          </>
        )}
        {animate && (
          <>
            <path ref={front} stroke="currentColor" opacity="0.32" />
            <path ref={back} stroke="currentColor" opacity="0.17" />
          </>
        )}
      </svg>
    </span>
  );
}
