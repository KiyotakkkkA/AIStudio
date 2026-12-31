export const HOLIDAY_MODES = ["none", "custom", "auto"] as const;
export type HolidayMode = (typeof HOLIDAY_MODES)[number];
export const HOLIDAYS = ["newYear", "halloween"] as const;
export type Holiday = (typeof HOLIDAYS)[number];
export type HolidaySetting = { mode: HolidayMode; choice: Holiday | null };

export function parseHoliday(value: unknown): HolidaySetting {
  if (typeof value === "object" && value !== null && "mode" in value && "choice" in value) {
    const mode = HOLIDAY_MODES.find((item) => item === value.mode);
    const choice = HOLIDAYS.find((item) => item === value.choice);
    if (mode) return { mode, choice: choice ?? null };
  }
  return { mode: "none", choice: null };
}

export function calendarHoliday(date: Date): Holiday | null {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  if (day >= 1227 || day <= 110) return "newYear";
  if (day >= 1029 && day <= 1102) return "halloween";
  return null;
}
