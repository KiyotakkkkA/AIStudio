import { mdiTextBoxOutline } from "@mdi/js";
import { DETAIL_PANEL_WIDTH } from "../../ui/molecules/SidePanel";

export const DETAIL_PANEL = {
  side: "right",
  title: "Детали запуска",
  hideLabel: "Скрыть детали запуска",
  showLabel: "Показать детали запуска",
  icon: mdiTextBoxOutline,
  width: DETAIL_PANEL_WIDTH,
} as const;
