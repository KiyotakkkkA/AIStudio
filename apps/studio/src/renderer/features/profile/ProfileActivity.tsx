import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { observer } from "mobx-react-lite";
import { useContext, useEffect } from "react";
import {
  mdiLayersTripleOutline,
  mdiChartLine,
  mdiTimerOutline,
  mdiTrophyOutline,
  mdiFire,
} from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import { HolidayContext } from "../../ui/holiday/HolidayScene";
import { HolidayLandscape } from "../../ui/holiday/HolidayLandscape";
import "./profile.css";
import { useStore } from "../../stores/useStore";
import type { RailIdentity } from "../../ui/organisms/NavRailTypes";
import ProfileAvatar from "../../ui/atoms/ProfileAvatar";
import { plural } from "../connections/connectionPresentation";
import ActivityCalendar from "./ActivityCalendar";

const days = (count: number) => plural(count, "день", "дня", "дней");
const number = (count: number) => count.toLocaleString("ru-RU");

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  if (hours > 0) return `${number(hours)} ч ${number(minutes)} мин`;
  if (minutes > 0) return `${number(minutes)} мин ${number(seconds % 60)} с`;
  return `${number(seconds)} с`;
}

export default observer(function ProfileActivity({
  identity,
  avatarUrl,
}: {
  readonly identity: RailIdentity;
  readonly avatarUrl: string | null;
}) {
  const { activity: store } = useStore();
  const holiday = useContext(HolidayContext);
  useEffect(() => {
    void store.load();
  }, [store]);
  const { activity, failed, loading } = store;
  const stats = activity && [
    {
      label: "Токены за всё время",
      value: number(activity.totalTokens),
      icon: mdiLayersTripleOutline,
    },
    { label: "Пик за день", value: number(activity.peakDailyTokens), icon: mdiChartLine },
    { label: "Самый долгий ответ", value: duration(activity.longestTurnMs), icon: mdiTimerOutline },
    { label: "Самая длинная серия", value: days(activity.longestStreak), icon: mdiTrophyOutline },
    { label: "Текущая серия", value: days(activity.currentStreak), icon: mdiFire },
  ];

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="profile-activity mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-8 sm:px-8 sm:py-10">
        <header className="profile-cover relative flex items-center gap-5 overflow-hidden rounded-frame border border-line bg-main-850 px-6 py-8">
          <div className="profile-portrait relative">
            <ProfileAvatar
              initials={identity.initials}
              url={avatarUrl}
              className="size-20 text-3xl"
            />
            {holiday && (
              <svg className="profile-hat" aria-hidden="true" viewBox="0 0 80 50">
                {holiday === "newYear" ? (
                  <>
                    <path fill="#c8363e" d="M10 42Q14 2 51 8Q69 11 75 30L56 22 61 42Z" />
                    <path fill="#f65856" d="M11 40Q21 1 52 9Q38 9 47 39Z" />
                    <path
                      stroke="#edfbff"
                      strokeWidth="11"
                      strokeLinecap="round"
                      fill="none"
                      d="M11 41Q34 36 61 42"
                    />
                    <circle cx="72" cy="30" r="7" fill="#edfbff" />
                  </>
                ) : (
                  <>
                    <path fill="#805bad" d="M12 39Q26 26 31 5L54 3 40 11Q43 28 59 37Z" />
                    <path fill="#543866" d="M36 8L54 3 40 11Q43 28 59 37H40Z" />
                    <path stroke="#e69941" strokeWidth="6" d="M20 30Q36 26 50 30" />
                    <ellipse cx="36" cy="39" rx="35" ry="6" fill="#9a78c6" />
                  </>
                )}
              </svg>
            )}
          </div>
          <h1 className="relative text-2xl font-bold tracking-tight text-main-50">
            {identity.name}
          </h1>
          <HolidayLandscape placement="profile" />
        </header>
        {stats && (
          <dl className="profile-stats grid gap-3">
            {stats.map(({ label, value, icon }) => (
              <div
                key={label}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-card border border-line bg-tile p-4"
              >
                <dt className="flex items-start justify-between gap-1 text-xs text-main-300">
                  {label}
                  <Icon path={icon} className="shrink-0" />
                </dt>
                <dd className="text-xl font-semibold tracking-tight text-main-50 tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {activity && <ActivityCalendar activity={activity} />}
        {loading && !activity && (
          <p role="status" className="text-sm text-main-400">
            Загрузка активности…
          </p>
        )}
        {failed && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-main-300">
            <p role="status">Не удалось загрузить активность.</p>
            <button
              type="button"
              onClick={() => void store.load()}
              className="rounded-control bg-main-750 px-3 py-1.5 text-main-50 hover:bg-main-700"
            >
              Повторить
            </button>
          </div>
        )}
      </div>
    </ScrollArea>
  );
});
