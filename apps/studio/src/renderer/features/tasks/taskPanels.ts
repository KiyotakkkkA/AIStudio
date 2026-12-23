import { mdiFilterOutline, mdiTextBoxOutline } from "@mdi/js";

export const FILTER_PANEL = {
  side: "left",
  title: "Фильтры",
  hideLabel: "Скрыть фильтры",
  showLabel: "Показать фильтры",
  icon: mdiFilterOutline,
  width: "clamp(11rem, 15vw, 15rem)",
} as const;

export const DETAIL_PANEL = {
  side: "right",
  title: "Детали запуска",
  hideLabel: "Скрыть детали запуска",
  showLabel: "Показать детали запуска",
  icon: mdiTextBoxOutline,
} as const;
