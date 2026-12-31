import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useFx } from "../motion/fx";
import { calendarHoliday, type Holiday, type HolidaySetting } from "../../app/holiday";
import "./holiday.css";
import Snowbank from "./Snowbank";

export const HolidayContext = createContext<Holiday | null>(null);

export function HolidayProvider({
  setting,
  children,
}: {
  setting: HolidaySetting;
  children: ReactNode;
}) {
  const { effects } = useFx();
  const auto = setting.mode === "auto" && effects !== "none";
  const [today, setToday] = useState(() => calendarHoliday(new Date()));
  useEffect(() => {
    if (!auto) return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(calendarHoliday(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [auto]);
  const holiday =
    effects === "none" ? null : auto ? today : setting.mode === "custom" ? setting.choice : null;
  return <HolidayContext value={holiday}>{children}</HolidayContext>;
}

export function Pumpkin() {
  return (
    <g>
      <path fill="#829752" d="M-2-8q-1-5 5-7l2 2q-4 2-3 6Z" />
      <ellipse rx="13" ry="10" fill="#c95021" />
      <ellipse rx="9" ry="10.5" fill="#f27a25" />
      <ellipse rx="4" ry="10" fill="#ff9d36" />
      <path fill="#55213b" d="M-10-5l7 3-6 2ZM10-5L3-2l6 2ZM-9 2l5 1v2h2V3h5v1h2V3l4-1Q0 14-9 2" />
      <path className="holiday-glint" fill="#ffed92" d="M-9-4l5 2-4 1ZM9-4L4-2l4 1Z" />
    </g>
  );
}

export function Bat() {
  return (
    <path
      fill="#795e9c"
      d="M0-2l3-3v4q5-6 13-5-5 3-5 8-5-2-7 2L0 7l-4-3q-2-4-7-2 0-5-5-8 8-1 13 5v-4Z"
    />
  );
}

export function Fir() {
  return (
    <g>
      <path fill="#318578" d="M-2 0v-5h-11l7-9h-4l7-9h-3l6-11 6 11H3l7 9H6l7 9H2v5Z" />
      <path fill="#b6e4f7" d="M0-34l5 9-5-2-5 2ZM-3-23l-7 9 7-2 3-5-5 3ZM-6-14l-7 9 9-3 3-5-6 4Z" />
      <circle className="holiday-glint" cy="-34" r="2.1" fill="#ffb44c" />
    </g>
  );
}

export function HolidayIllustration() {
  const holiday = useContext(HolidayContext);
  if (!holiday) return null;
  const winter = holiday === "newYear";
  return (
    <svg aria-hidden="true" viewBox="0 0 200 40" className="holiday-trim">
      {winter ? (
        <>
          <path d="M8 1Q54 26 100 5Q146 26 192 1" fill="none" stroke="#54988c" strokeWidth="1.6" />
          {[6, 11, 14, 14, 12, 8, 8, 12, 14, 14, 11, 6].map((y, i) => (
            <g key={i} transform={`translate(${17 + i * 15} ${y}) rotate(${((i % 3) - 1) * 16})`}>
              <path stroke="#318578" strokeWidth="2" d="M0 0v4" />
              <ellipse
                className="holiday-glint"
                style={{ animationDelay: `-${i * 0.7}s` }}
                cy="6"
                rx="2.6"
                ry="3.6"
                fill={["#ffb44c", "#80c9ed", "#ef6864", "#77cbaa"][i % 4]}
              />
            </g>
          ))}
        </>
      ) : (
        <>
          <path fill="#ffb44c" d="M44 7a12 12 0 1 0 13 18A15 15 0 0 1 44 7" />
          <g transform="translate(23 23) rotate(-18) scale(.72)">
            <Bat />
          </g>
          <g transform="translate(162 13) rotate(15)">
            <Bat />
          </g>
          <g className="holiday-spider">
            <path stroke="#917aa9" d="M100 0v19" />
            <path
              stroke="#9976b5"
              strokeWidth="1.6"
              fill="none"
              d="M96 21l-6-5-5 5m11 3-8-1-3 6m12-2-6 3-1 5m14-14 6-5 5 5m-11 3 8-1 3 6m-12-2 6 3 1 5"
            />
            <ellipse cx="100" cy="24" rx="7" ry="8" fill="#805692" />
            <path stroke="#ffd285" strokeWidth="2" d="M97 23v3m6-3v3" />
          </g>
        </>
      )}
    </svg>
  );
}

function Snowman() {
  return (
    <svg className="holiday-snowman" viewBox="0 0 60 46">
      <path
        fill="none"
        stroke="#b6896b"
        strokeWidth="2"
        strokeLinecap="round"
        d="M23 33 10 25 9 20M10 25 4 24M38 33 49 23 55 21M49 23 50 17"
      />
      <ellipse cx="30" cy="34" rx="14" ry="11" fill="#a6d7ef" />
      <ellipse cx="32" cy="33" rx="12" ry="10" fill="#effbff" />
      <circle cx="30" cy="18" r="10" fill="#d9f4ff" />
      <path fill="#f56355" d="M19 23q11 3 21-1l2 4-8 2-5 12-5-2 4-10-10-1Z" />
      <path fill="#da4343" d="M20 14Q20 1 34 5L44 9 38 10 38 14Z" />
      <path stroke="#ff8268" strokeWidth="4" strokeLinecap="round" d="M20 14 39 12" />
      <circle cx="44" cy="9" r="3" fill="#fff" />
      <path fill="#fa8a29" d="M33 17 44 20 33 21Z" />
      <g fill="#20394a">
        <circle cx="29" cy="17" r="1.4" />
        <circle cx="36" cy="16" r="1.4" />
        <circle cx="34" cy="31" r="1.3" />
        <circle cx="34" cy="36" r="1.3" />
      </g>
    </svg>
  );
}

export function ComposerOrnament({ running }: { running: boolean }) {
  const holiday = useContext(HolidayContext);
  const { motion, effects } = useFx();
  if (!holiday) return null;
  const full = motion === "full" && effects === "full";
  return (
    <div aria-hidden="true" className="holiday-ledge" data-running={running}>
      {holiday === "newYear" ? (
        <>
          <Snowman />
          {full ? <Snowbank running={running} /> : <div className="holiday-frost" />}
        </>
      ) : (
        <svg className="holiday-cat" viewBox="0 0 76 44">
          <path
            className="holiday-tail"
            fill="none"
            stroke="#796495"
            strokeWidth="5"
            strokeLinecap="round"
            d="M27 40C2 42 2 23 10 23S16 31 13 31"
          />
          <path
            fill="#796495"
            d="M15 44Q15 30 28 26L25 6 34 13Q42 10 48 13L57 4 54 26Q64 31 65 44Z"
          />
          <path
            fill="#3d3058"
            d="M18 44Q18 31 31 27L28 12 35 17Q42 13 48 17L54 10 51 27Q62 31 62 44Z"
          />
          <g className="holiday-eyes" fill="#ffcd62">
            <path d="M32 21Q39 20 39 24Q34 27 32 21ZM50 21Q43 20 43 24Q48 27 50 21Z" />
          </g>
          <path stroke="#d58795" strokeWidth="2" d="M40 27h3" />
        </svg>
      )}
      <svg aria-hidden="true" className="holiday-composer" viewBox="0 0 116 35">
        {holiday === "newYear" ? (
          <>
            <path
              fill="#c7e9fa"
              d="M0 31Q9 25 22 27Q35 20 52 26Q66 20 82 26Q103 23 116 32L98 32Q94 39 89 32H52Q46 37 43 32Z"
            />
            <g transform="translate(80 17) rotate(14)">
              <path
                stroke="#67ad9e"
                strokeWidth="2"
                fill="none"
                d="M0 6L-31-3m31 9L19-11M0 6L1-14"
              />
              <path
                fill="#459887"
                d="M-4 5-24-7-19 0-33 3ZM2 6L12-12 13-5 25-7ZM0 4-6-12 0-8 4-17Z"
              />
              <circle cx="-4" cy="5" r="4" fill="#cb4141" />
              <circle cx="3" cy="3" r="4" fill="#ee6556" />
            </g>
          </>
        ) : (
          <>
            <g transform="translate(52 15) scale(.65) rotate(-12)" className="holiday-wing">
              <Bat />
            </g>
            <g transform="translate(86 19)">
              <Pumpkin />
            </g>
            <g transform="translate(103 24) scale(.6)">
              <Pumpkin />
            </g>
          </>
        )}
      </svg>
    </div>
  );
}

export function HolidayWeather({ empty }: { empty: boolean }) {
  const holiday = useContext(HolidayContext);
  const { effects, motion } = useFx();
  if (!holiday || effects !== "full" || motion !== "full") return null;
  const winter = holiday === "newYear";
  return (
    <div
      aria-hidden="true"
      className={`holiday-weather ${empty ? "" : "holiday-edges"} ${winter ? "holiday-snow" : "holiday-embers"}`}
    >
      {empty && <div className="holiday-sky" />}
      {Array.from({ length: winter ? 36 : 18 }, (_, i) => {
        const size = winter && i % 5 === 0 ? 10 : 2 + ((i * 7) % 4);
        const x = empty ? `${(i * 61) % 100}%` : i % 2 ? `calc(100% - ${i % 18}px)` : `${i % 18}px`;
        return (
          <span
            key={i}
            style={{
              left: x,
              width: size,
              height: size,
              animationDuration: `${(winter ? 10 : 6) + ((i * 5) % 9)}s`,
              animationDelay: `-${i * 3.71}s`,
            }}
          />
        );
      })}
    </div>
  );
}
