import { type RefObject, useEffect, useRef, useState } from "react";
import type { BrowserCommand, BrowserState } from "@zvs/shared";
import {
  mdiAlertCircleOutline,
  mdiArrowLeft,
  mdiArrowRight,
  mdiClose,
  mdiCodeTags,
  mdiCookieOutline,
  mdiDotsVertical,
  mdiLock,
  mdiLockOpenVariantOutline,
  mdiMagnify,
  mdiReload,
  mdiRobotOutline,
  mdiStar,
  mdiStarOutline,
} from "@mdi/js";
import Icon from "./Icon";
import IconButton from "./IconButton";
import { displayAddress } from "./address";
import { AGENT_CLOSE, AGENT_OPEN } from "./agentCopy";
import { BOOKMARK_ADD, BOOKMARK_REMOVE } from "./bookmarkCopy";
import { SECURITY_HINT, SECURITY_LABELS, SITES_TITLE } from "./browserCopy";
import type { MenuPoint } from "./menus";
import { DEVTOOLS_CLOSE, DEVTOOLS_OPEN } from "./networkCopy";
import {
  ADDRESS_LABEL,
  ADDRESS_PLACEHOLDER,
  BACK,
  BROWSER_MENU,
  FORWARD,
  RELOAD_PAGE,
  STOP_LOADING,
  ZOOM_RESET,
  zoomValue,
} from "./toolbarCopy";

const SECURITY_ICONS = {
  https: mdiLock,
  http: mdiLockOpenVariantOutline,
  none: mdiMagnify,
  error: mdiAlertCircleOutline,
} as const;

const SECURITY_TEXT = new Set(["http", "error"]);
const DEFAULT_ZOOM = 100;

interface ToolbarProps {
  readonly state: BrowserState;
  readonly error: string | undefined;
  readonly menuOpen: boolean;
  readonly input: RefObject<HTMLInputElement | null>;
  readonly send: (command: BrowserCommand) => void;
  readonly onMenu: (point: MenuPoint) => void;
}

export default function Toolbar({ state, error, menuOpen, input, send, onMenu }: ToolbarProps) {
  const active = state.tabs.find((tab) => tab.id === state.activeId);
  const url = active?.url ?? "";
  const security = active?.security ?? "none";
  const loading = active?.loading ?? false;
  const zoom = active?.zoom ?? DEFAULT_ZOOM;
  const [address, setAddress] = useState("");
  const [editing, setEditing] = useState(false);
  const opened = useRef(false);
  useEffect(() => setAddress(url), [url, active?.id]);

  return (
    <form
      className="toolbar"
      onSubmit={(event) => {
        event.preventDefault();
        if (address.trim().length === 0) return;
        send({ action: "navigate", url: address });
        input.current?.blur();
      }}
    >
      <div className="nav-group">
        <IconButton
          path={mdiArrowLeft}
          label={BACK}
          disabled={!active?.canGoBack}
          onClick={() => send({ action: "back" })}
        />
        <IconButton
          path={mdiArrowRight}
          label={FORWARD}
          disabled={!active?.canGoForward}
          onClick={() => send({ action: "forward" })}
        />
        <IconButton
          path={loading ? mdiClose : mdiReload}
          label={loading ? STOP_LOADING : RELOAD_PAGE}
          disabled={!loading && url.length === 0}
          onClick={(event) =>
            send({ action: loading ? "stop" : event.shiftKey ? "hardReload" : "reload" })
          }
        />
      </div>
      <div className="omnibox">
        <span
          className={`security ${security}`}
          title={security === "https" ? SECURITY_HINT : SECURITY_LABELS[security]}
        >
          <Icon path={SECURITY_ICONS[security]} size={14} />
          <span className={SECURITY_TEXT.has(security) ? "security-label" : "sr-only"}>
            {SECURITY_LABELS[security]}
          </span>
        </span>
        <input
          ref={input}
          aria-label={ADDRESS_LABEL}
          placeholder={ADDRESS_PLACEHOLDER}
          value={editing ? address : displayAddress(address, state.fullUrl)}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setAddress(event.target.value)}
          onFocus={(event) => {
            setEditing(true);
            const field = event.target;
            requestAnimationFrame(() => field.select());
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            setAddress(url);
            event.currentTarget.blur();
          }}
        />
        {error ? (
          <span className="address-error" role="alert" title={error}>
            <Icon path={mdiAlertCircleOutline} size={15} />
            <span className="sr-only">{error}</span>
          </span>
        ) : null}
        {zoom === DEFAULT_ZOOM ? null : (
          <button
            type="button"
            className="zoom-badge"
            title={ZOOM_RESET}
            onClick={() => send({ action: "zoom", step: "reset" })}
          >
            {zoomValue(zoom)}
          </button>
        )}
        <IconButton
          path={state.bookmarked ? mdiStar : mdiStarOutline}
          label={state.bookmarked ? BOOKMARK_REMOVE : BOOKMARK_ADD}
          className="toggle bookmark-toggle"
          aria-pressed={state.bookmarked}
          disabled={url.length === 0}
          onClick={() => send({ action: "bookmarkToggle" })}
        />
      </div>
      <div className="nav-group">
        <IconButton
          path={mdiCookieOutline}
          label={SITES_TITLE}
          className="toggle"
          aria-pressed={state.sitesVisible}
          onClick={() => send({ action: "sites", visible: !state.sitesVisible })}
        />
        <IconButton
          path={mdiRobotOutline}
          label={state.agentVisible ? AGENT_CLOSE : AGENT_OPEN}
          className="toggle"
          aria-pressed={state.agentVisible}
          onClick={() => send({ action: "agent", visible: !state.agentVisible })}
        />
        <IconButton
          path={mdiCodeTags}
          label={state.devtoolsVisible ? DEVTOOLS_CLOSE : DEVTOOLS_OPEN}
          className="toggle"
          aria-pressed={state.devtoolsVisible}
          onClick={() => send({ action: "devtools", visible: !state.devtoolsVisible })}
        />
        <IconButton
          tooltip="top-right"
          path={mdiDotsVertical}
          label={BROWSER_MENU}
          className="toggle"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onPointerDown={() => {
            opened.current = menuOpen;
          }}
          onClick={(event) => {
            const wasOpen = opened.current;
            opened.current = false;
            if (wasOpen) return;
            const box = event.currentTarget.getBoundingClientRect();
            onMenu({ x: box.right, y: box.bottom + 6 });
          }}
        />
      </div>
      {loading ? <span className="load-progress" aria-hidden="true" /> : null}
    </form>
  );
}
