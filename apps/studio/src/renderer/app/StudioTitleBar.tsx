import Icon from "../ui/atoms/Icon";
import { ROUTES } from "./routes";
import { mdiArrowLeft, mdiArrowRight, mdiDockLeft, mdiBullhornOutline } from "@mdi/js";
import { useEffect, useState, type MouseEvent } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import IconButton from "../ui/atoms/buttons/IconButton";
import {
  canGoBack,
  canGoForward,
  historyIndex,
  startPosition,
  stepPosition,
} from "./historyPosition";
import {
  TITLE_BAR_BACK,
  TITLE_BAR_COLLAPSE_RAIL,
  TITLE_BAR_EXPAND_RAIL,
  TITLE_BAR_FORWARD,
  CHANGELOG_TITLE,
} from "./titleBarCopy";
import WindowControls, { useWindowFrame } from "./WindowControls";
import StudioSearch from "./StudioSearch";
import { HolidayIllustration } from "../ui/holiday/HolidayScene";

interface StudioTitleBarProps {
  readonly railCollapsed: boolean;
  readonly onToggleRail: () => void;
}

const BAR_ICON_TONE = "text-main-400 hover:bg-main-800 hover:text-main-50";
const INTERACTIVE =
  "button, a, input, [role='menu'], [role='menuitem'], [role='dialog'], [data-titlebar-interactive]";

function useHistoryPosition() {
  const location = useLocation();
  const step = useNavigationType();
  const [position, setPosition] = useState(() => startPosition(historyIndex(window.history.state)));
  useEffect(() => {
    setPosition((current) => stepPosition(current, step, historyIndex(window.history.state)));
  }, [location.key, step]);
  return position;
}

export default function StudioTitleBar({ railCollapsed, onToggleRail }: StudioTitleBarProps) {
  const navigate = useNavigate();
  const position = useHistoryPosition();
  const { pathname } = useLocation();
  const { maximized, send } = useWindowFrame();

  const startDrag = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    send(event.detail === 2 ? "window.toggleMaximize" : "window.drag");
  };

  return (
    <header
      className="flex h-10 flex-none items-center bg-window-frame select-none"
      onMouseDown={startDrag}
    >
      <div className="flex flex-none items-center gap-0.5 pl-2">
        <IconButton
          label={TITLE_BAR_BACK}
          tooltip="bottom-left"
          path={mdiArrowLeft}
          iconSize={16}
          toneClassName={BAR_ICON_TONE}
          disabled={!canGoBack(position)}
          onClick={() => void navigate(-1)}
        />
        <IconButton
          label={TITLE_BAR_FORWARD}
          tooltip="bottom-left"
          path={mdiArrowRight}
          iconSize={16}
          toneClassName={BAR_ICON_TONE}
          disabled={!canGoForward(position)}
          onClick={() => void navigate(1)}
        />
        <IconButton
          label={railCollapsed ? TITLE_BAR_EXPAND_RAIL : TITLE_BAR_COLLAPSE_RAIL}
          tooltip="bottom-left"
          path={mdiDockLeft}
          iconSize={16}
          toneClassName={BAR_ICON_TONE}
          onClick={onToggleRail}
        />
        <span className="mx-1.5 h-4 w-px bg-line" />
        <button
          type="button"
          aria-current={pathname === ROUTES.changelog ? "page" : undefined}
          className="flex h-7 items-center gap-1.5 rounded-control px-2.5 text-caption font-medium text-main-300 hover:bg-main-800 hover:text-main-50 aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-light"
          onClick={() => {
            if (pathname !== ROUTES.changelog) void navigate(ROUTES.changelog);
          }}
        >
          <Icon path={mdiBullhornOutline} size={15} />
          {CHANGELOG_TITLE}
        </button>
      </div>
      <div className="flex h-full min-w-0 flex-1 justify-center overflow-hidden">
        <HolidayIllustration />
      </div>
      <StudioSearch />
      <WindowControls maximized={maximized} send={send} />
    </header>
  );
}
