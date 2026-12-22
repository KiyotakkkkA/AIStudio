import { mdiCancel, mdiCheckCircleOutline, mdiHelpCircleOutline } from "@mdi/js";
import type { ToolTier } from "@zvs/shared";
import IconButton from "../../ui/atoms/buttons/IconButton";
import { TIER_HINTS, TIER_LABELS, TIER_TEXT } from "../connections/connectionPresentation";

const NEXT_TIER: Record<ToolTier, ToolTier> = { auto: "ask", ask: "off", off: "auto" };
const TIER_ICONS: Record<ToolTier, string> = {
  auto: mdiCheckCircleOutline,
  ask: mdiHelpCircleOutline,
  off: mdiCancel,
};
const PERMISSION_TONES: Record<ToolTier, string> = {
  auto: `${TIER_TEXT.auto} hover:bg-ok/10`,
  ask: `${TIER_TEXT.ask} hover:bg-warn/10`,
  off: "text-err hover:bg-err/10",
};

export default function ToolTierButton({
  tier,
  toolName,
  disabled = false,
  onChange,
}: {
  readonly tier: ToolTier;
  readonly toolName: string;
  readonly disabled?: boolean;
  readonly onChange: (tier: ToolTier) => void;
}) {
  const nextTier = NEXT_TIER[tier];
  return (
    <IconButton
      path={TIER_ICONS[tier]}
      label={`${TIER_HINTS[tier]}.`}
      aria-label={`${toolName}: ${TIER_HINTS[tier]}. Переключить на ${TIER_LABELS[nextTier]}`}
      toneClassName={PERMISSION_TONES[tier]}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onChange(nextTier);
      }}
    />
  );
}
