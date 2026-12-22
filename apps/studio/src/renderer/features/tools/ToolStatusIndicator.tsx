import { mdiAlertCircleOutline, mdiAlertOutline } from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import type { Unavailability } from "./toolPresentation";

export default function ToolStatusIndicator({ problem }: { readonly problem: Unavailability }) {
  return (
    <span
      role="img"
      aria-label={problem.title}
      className={`flex size-6 flex-none items-center justify-center ${problem.tone === "err" ? "text-err" : "text-warn"}`}
    >
      <Icon path={problem.tone === "err" ? mdiAlertCircleOutline : mdiAlertOutline} size={16} />
    </span>
  );
}
