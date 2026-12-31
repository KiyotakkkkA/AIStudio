import { useContext, useId } from "react";
import type { Holiday } from "../../app/holiday";
import { Bat, Fir, HolidayContext, Pumpkin } from "./HolidayScene";

function AlpineVillage() {
  return (
    <>
      <path
        fill="#5486ab"
        opacity=".42"
        d="M0 92 54 43 70 56 107 20 168 84 234 42 261 62 305 31 360 81V110H0Z"
      />
      <path
        fill="#deefff"
        opacity=".86"
        d="M80 47 107 20 137 52 114 37 113 45 100 34ZM286 48 305 31 326 50 304 40 303 45 298 42Z"
      />
      <path fill="#366780" d="M0 92Q60 56 145 89T360 69V110H0Z" />
      {[19, 38, 54, 110, 126, 239, 315, 339].map((x, i) => (
        <g
          key={x}
          transform={`translate(${x} ${91 - (i % 3) * 4}) scale(${0.66 + (i % 4) * 0.29})`}
        >
          <Fir />
        </g>
      ))}
      <g transform="translate(254 57)">
        <path
          className="holiday-smoke"
          d="M35 0c-13-14 15-13 0-29"
          fill="none"
          stroke="#c5e7fa"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path fill="#743e36" d="M2 16 15 1H47L57 16V36H2ZM31 5V-3H38V5" />
        <path fill="#bb6542" d="M2 16 15 1 29 16V36H2Z" />
        <path fill="#d3efff" d="M-3 17 13-2H48L61 17H27L15 5 3 18Z" />
        <path fill="#80b6d6" d="M27 17H61L57 20H29Z" />
        <path
          className="holiday-glint"
          fill="#ffe39a"
          d="M10 20h10v14H10ZM34 23h6v6h-6ZM46 23h6v6h-6Z"
        />
      </g>
      <path fill="#99c8df" d="M0 84Q78 103 142 89T360 92V110H0Z" />
      <path fill="#deefff" d="M0 95Q63 77 158 97T360 87V110H0Z" />
      <g transform="translate(85 100) scale(1.8)">
        <Fir />
      </g>
      <g transform="translate(62 102) scale(1.15)">
        <Fir />
      </g>
      <g transform="translate(318 102) scale(1.32)">
        <Fir />
      </g>
    </>
  );
}

function LanternHill() {
  return (
    <>
      <path fill="#71588e" opacity=".6" d="M0 97Q70 27 160 86T360 58V110H0Z" />
      <g transform="translate(59 15) rotate(-6 25 70)">
        <path
          fill="#342849"
          d="M0 77V51L10 37 11 17H27L26 43 34 40 37 29H50L55 54 61 60 57 61 56 77Z"
        />
        <path
          fill="#4f3766"
          d="M-5 22Q14 10 17-11Q22 10 34 20L21 18 19 22ZM25 34Q42 23 44 6Q49 23 58 31L48 30 45 33ZM-6 56 15 32 35 56 15 45Z"
        />
        <path
          className="holiday-glint"
          fill="#ffbd59"
          d="M15 25h3v8h-3ZM21 25h3v8h-3ZM40 38h4v8h-4ZM47 37h3v8h-3ZM7 59h4v7H7ZM22 59h4v7h-4ZM35 75V61q5-10 10 0V75Z"
        />
      </g>
      <path fill="#322742" d="M0 94Q76 64 143 91T360 63V110H0Z" />
      <path
        fill="#49345d"
        d="M268 87Q276 67 269 47L252 43 240 28 255 39 267 40 258 16 268 30 274 25 283 8 278 30 272 36 279 55 292 43 303 26 298 43 315 38 293 51 281 65 286 87Z"
      />
      {[0, 1, 2].map((i) => (
        <g key={i} className="holiday-flight" style={{ animationDelay: `-${i * 2}s` }}>
          <g
            transform={`translate(${122 + i * 46} ${24 + (i % 2) * 11}) rotate(${i * 18 - 20}) scale(${0.53 + i * 0.17})`}
          >
            <Bat />
          </g>
        </g>
      ))}
      <path fill="#523a64" d="M0 100Q102 80 171 98T360 84V110H0Z" />
      <g transform="translate(245 86) scale(1.48)">
        <Pumpkin />
      </g>
      <g transform="translate(272 94) rotate(8)">
        <Pumpkin />
      </g>
      <g transform="translate(45 93) scale(.82)">
        <Pumpkin />
      </g>
    </>
  );
}

export function HolidayLandscape({
  placement,
  preview,
}: {
  placement: "rail" | "preview" | "greeting" | "profile";
  preview?: Holiday;
}) {
  const current = useContext(HolidayContext);
  const id = useId();
  const holiday = preview ?? current;
  if (!holiday) return null;
  const winter = holiday === "newYear";
  const moonX = winter ? 232 : 84;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 110"
      className={`holiday-landscape holiday-landscape-${placement}`}
    >
      <defs>
        <radialGradient id={id}>
          <stop stopColor={winter ? "#4acbd6" : "#f5843c"} stopOpacity=".42" />
          <stop offset="1" stopColor={winter ? "#427bc2" : "#8e47bd"} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="180" cy="89" rx="180" ry="89" fill={`url(#${id})`} />
      <circle
        cx={moonX}
        cy={winter ? 31 : 40}
        r={winter ? 17 : 34}
        fill={winter ? "#c9efff" : "#ffad54"}
      />
      {Array.from({ length: 25 }, (_, i) => (
        <circle
          key={i}
          className="holiday-glint"
          style={{ animationDelay: `-${i * 0.53}s` }}
          cx={((i * 73) % 340) + 10}
          cy={((i * 37) % 70) + 7}
          r={i % 3 === 1 ? 1.45 : 0.8}
          fill={winter ? "#a5dbff" : "#ffbf6a"}
        />
      ))}
      {winter ? <AlpineVillage /> : <LanternHill />}
    </svg>
  );
}
