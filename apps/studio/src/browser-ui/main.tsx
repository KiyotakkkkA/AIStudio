import "./tauriBridge";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { BrowserArea, BrowserCommand, BrowserCookie, BrowserState } from "@zvs/shared";
import {
  mdiArrowLeft,
  mdiCookieOutline,
  mdiDeleteSweepOutline,
  mdiMagnify,
  mdiMinus,
  mdiPlus,
  mdiRefresh,
  mdiTrashCanOutline,
  mdiWeb,
} from "@mdi/js";
import "../renderer/app/theme.css";
import "./style.css";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import Icon from "./Icon";
import AgentPanel from "./AgentPanel";
import { applyChromeAppearance } from "./appearance";
import ApprovalBar from "./ApprovalBar";
import DownloadBar from "./DownloadBar";
import IconButton from "./IconButton";
import Menu from "./Menu";
import NetworkPanel from "./NetworkPanel";
import TabStrip from "./TabStrip";
import Toolbar from "./Toolbar";
import { AGENT_ACTION_FAILED } from "./agentCopy";
import { BOOKMARKS_TITLE, bookmarkLabel } from "./bookmarkCopy";
import { type MenuAction, type MenuPoint, browserMenu, tabMenu } from "./menus";
import { shortcutCommand } from "./shortcuts";
import { TAB_MENU } from "./tabCopy";
import { BROWSER_MENU, ZOOM_IN, ZOOM_LABEL, ZOOM_OUT, ZOOM_RESET, zoomValue } from "./toolbarCopy";
import BookmarkIcon from "./BookmarkIcon";
import {
  ACTION_FAILED,
  CANCEL,
  CLEAR_SITE,
  CONFIRM_REMOVAL,
  COPY_FAILED,
  PROFILE_LABEL,
  REMOVE_COOKIE,
  SESSION_COOKIE,
  SITES_EMPTY,
  SITES_EMPTY_HINT,
  SITES_HINT,
  SITES_NOTHING_FOUND,
  SITES_TITLE,
  confirmTitle,
  cookiesWord,
  expiryLabel,
  sitesWord,
} from "./browserCopy";

declare global {
  interface Window {
    zvs: {
      call(channel: string, payload: unknown): Promise<unknown>;
      subscribe(handler: (state: unknown) => void): () => void;
    };
  }
}

const FOCUS_ADDRESS_EVENT = "zvs:focus-address";

type OpenMenu =
  | { readonly kind: "tab"; readonly id: string; readonly point: MenuPoint }
  | { readonly kind: "browser"; readonly point: MenuPoint };

function siteInitial(domain: string): string {
  return domain.replace(/^\./, "").charAt(0).toUpperCase() || "·";
}

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

function useOsDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia(DARK_SCHEME_QUERY).matches);
  useEffect(() => {
    const list = window.matchMedia(DARK_SCHEME_QUERY);
    const sync = () => setDark(list.matches);
    list.addEventListener("change", sync);
    return () => list.removeEventListener("change", sync);
  }, []);
  return dark;
}

function BrowserApp() {
  const [state, setState] = useState<BrowserState>({
    tabs: [],
    activeId: null,
    sitesVisible: false,
    devtoolsVisible: false,
    agentVisible: false,
    agent: {
      status: "idle",
      runId: null,
      task: null,
      steps: 0,
      pace: 0,
      limit: 0,
      target: null,
      approval: null,
      actions: [],
      origin: null,
      grants: [],
    },
    appearance: { theme: "system", darkPalette: "zvs-dark", lightPalette: "zvs-light" },
    fullUrl: false,
    downloads: [],
    bookmarked: false,
    bookmarks: [],
    canReopen: false,
  });
  const osDark = useOsDark();
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const addressInput = useRef<HTMLInputElement>(null);
  const overlayQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [error, setError] = useState("");
  const [cookies, setCookies] = useState<BrowserCookie[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<BrowserCommand | null>(null);
  const active = state.tabs.find((tab) => tab.id === state.activeId);

  async function send(command: BrowserCommand) {
    setError("");
    try {
      const result = await window.zvs.call("browser.command", command);
      if (Array.isArray(result)) setCookies(result as BrowserCookie[]);
      else setState(result as BrowserState);
    } catch {
      setError(command.action.startsWith("agent") ? AGENT_ACTION_FAILED : ACTION_FAILED);
    }
  }

  function sendAgent(command: BrowserCommand) {
    setAgentBusy(true);
    void send(command).finally(() => setAgentBusy(false));
  }

  const setOverlay = useCallback((area: BrowserArea | undefined) => {
    const command: BrowserCommand =
      area === undefined ? { action: "overlay" } : { action: "overlay", area };
    overlayQueue.current = overlayQueue.current
      .then(() => window.zvs.call("browser.command", command))
      .catch(() => undefined);
  }, []);

  const closeMenu = useCallback(() => setMenu(null), []);

  function focusAddress() {
    addressInput.current?.focus();
    addressInput.current?.select();
  }

  function run(command: BrowserCommand) {
    void send(command).then(() => {
      if (command.action === "new" && command.url === undefined) focusAddress();
    });
  }

  function runMenuAction(action: MenuAction) {
    if (action.kind === "command") run(action.command);
    else navigator.clipboard.writeText(action.text).catch(() => setError(COPY_FAILED));
  }

  useEffect(() => {
    window.addEventListener(FOCUS_ADDRESS_EVENT, focusAddress);
    return () => window.removeEventListener(FOCUS_ADDRESS_EVENT, focusAddress);
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const result = shortcutCommand(event, state);
      if (result === null) return;
      event.preventDefault();
      setMenu(null);
      if (result === "focusAddress") focusAddress();
      else run(result);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  useEffect(() => {
    const unsubscribe = window.zvs.subscribe((value) => setState(value as BrowserState));
    void send({ action: "state" });
    return unsubscribe;
  }, []);
  useEffect(() => applyChromeAppearance(state.appearance, osDark), [state.appearance, osDark]);
  useEffect(() => {
    if (!state.sitesVisible) return;
    void send({ action: "cookies" });
    const timer = window.setInterval(() => void send({ action: "cookies" }), 5000);
    return () => window.clearInterval(timer);
  }, [state.sitesVisible]);

  const filtered = cookies.filter((cookie) =>
    `${cookie.domain} ${cookie.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  const domains = [...new Set(filtered.map((cookie) => cookie.domain))].sort();
  const allDomains = new Set(cookies.map((cookie) => cookie.domain)).size;
  const agent = state.agent;
  const browserError = error || active?.error;
  const menuGroups =
    menu === null
      ? []
      : menu.kind === "tab"
        ? tabMenu(state.tabs, menu.id, state.canReopen)
        : browserMenu(state);

  return (
    <>
      <header>
        <div className="page-heading">
          <div className="page-title">
            <span className="title-mark">
              <Icon path={mdiWeb} size={18} />
            </span>
            <div className="page-title-text">
              <h1>Браузер</h1>
              <span className="heading-subtitle">Рабочее пространство</span>
            </div>
          </div>
          <span className="profile-chip">
            <span className="profile-dot" />
            {PROFILE_LABEL}
          </span>
        </div>
        <TabStrip
          tabs={state.tabs}
          activeId={state.activeId}
          menuId={menu?.kind === "tab" ? menu.id : null}
          send={(command) => void send(command)}
          onNewTab={() => run({ action: "new" })}
          onMenu={(id, point) => setMenu({ kind: "tab", id, point })}
        />
        <Toolbar
          state={state}
          error={browserError}
          menuOpen={menu?.kind === "browser"}
          input={addressInput}
          send={(command) => void send(command)}
          onMenu={(point) => setMenu({ kind: "browser", point })}
        />
      </header>
      <main>
        <div className="page-column">
          <ScrollArea orientation="vertical" className="page-area">
            {state.sitesVisible ? (
              <section className="sites">
                <div className="sites-heading">
                  <span className="title-mark">
                    <Icon path={mdiCookieOutline} size={18} />
                  </span>
                  <div className="sites-heading-text">
                    <h1>{SITES_TITLE}</h1>
                    <p>{SITES_HINT}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void send({ action: "sites", visible: false })}
                  >
                    <Icon path={mdiArrowLeft} size={15} />
                    Назад
                  </button>
                </div>
                <div className="filters">
                  <label className="search">
                    <Icon path={mdiMagnify} />
                    <input
                      aria-label="Поиск куки"
                      placeholder="Поиск по домену или имени"
                      value={query}
                      spellCheck={false}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <span className="stat">{sitesWord(allDomains)}</span>
                  <span className="stat">{cookiesWord(cookies.length)}</span>
                  <button type="button" onClick={() => void send({ action: "cookies" })}>
                    <Icon path={mdiRefresh} size={15} />
                    Обновить
                  </button>
                </div>
                {domains.length === 0 && (
                  <div className="empty">
                    <span className="empty-mark">
                      <Icon path={mdiCookieOutline} size={22} />
                    </span>
                    <strong>{cookies.length === 0 ? SITES_EMPTY : SITES_NOTHING_FOUND}</strong>
                    {cookies.length === 0 ? <p>{SITES_EMPTY_HINT}</p> : null}
                  </div>
                )}
                {domains.map((domain) => {
                  const rows = filtered.filter((cookie) => cookie.domain === domain);
                  return (
                    <article key={domain}>
                      <div className="site-heading">
                        <span className="site-avatar" aria-hidden="true">
                          {siteInitial(domain)}
                        </span>
                        <h2>{domain}</h2>
                        <span className="count">{cookiesWord(rows.length)}</span>
                        <button
                          type="button"
                          className="danger-soft"
                          disabled={busy}
                          onClick={() => setConfirmation({ action: "clearSite", domain })}
                        >
                          <Icon path={mdiDeleteSweepOutline} size={15} />
                          {CLEAR_SITE}
                        </button>
                      </div>
                      <table>
                        <thead>
                          <tr>
                            <th>Имя / путь</th>
                            <th>Флаги</th>
                            <th>Истекает</th>
                            <th className="actions">
                              <span className="sr-only">Действия</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((cookie) => (
                            <tr key={cookie.id}>
                              <td className="cookie-name">
                                {cookie.name}
                                <small>{cookie.path}</small>
                              </td>
                              <td>
                                <span className="flags">
                                  {cookie.secure ? <span className="flag ok">Secure</span> : null}
                                  {cookie.httpOnly ? (
                                    <span className="flag info">HttpOnly</span>
                                  ) : null}
                                  {!cookie.secure && !cookie.httpOnly ? (
                                    <span className="muted">—</span>
                                  ) : null}
                                </span>
                              </td>
                              <td className="expiry">
                                {cookie.session ? (
                                  <span className="flag neutral">{SESSION_COOKIE}</span>
                                ) : cookie.expirationDate ? (
                                  expiryLabel(cookie.expirationDate)
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td className="actions">
                                <button
                                  type="button"
                                  className="row-action"
                                  aria-label={REMOVE_COOKIE}
                                  title={REMOVE_COOKIE}
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirmation({ action: "removeCookie", id: cookie.id })
                                  }
                                >
                                  <Icon path={mdiTrashCanOutline} size={15} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </article>
                  );
                })}
                {confirmation && (
                  <div className="overlay zvs-blur-backdrop">
                    <div role="dialog" aria-modal="true" aria-labelledby="confirm-title">
                      <span className="dialog-mark">
                        <Icon path={mdiTrashCanOutline} size={18} />
                      </span>
                      <h2 id="confirm-title">
                        {confirmTitle(
                          confirmation.action === "clearSite" ? confirmation.domain : null,
                        )}
                      </h2>
                      <p>Сеанс на сайте может завершиться; войти можно снова.</p>
                      <div className="dialog-actions">
                        <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>
                          {CANCEL}
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => {
                            setBusy(true);
                            void send(confirmation).finally(() => {
                              setBusy(false);
                              setConfirmation(null);
                            });
                          }}
                        >
                          {CONFIRM_REMOVAL}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              !active?.url && (
                <section className="welcome">
                  <span className="badge">{PROFILE_LABEL}</span>
                  <div className="welcome-icon">
                    <Icon path={mdiWeb} size={28} />
                  </div>
                  <h1>Новая вкладка</h1>
                  {state.bookmarks.length > 0 && (
                    <nav className="bookmarks" aria-label={BOOKMARKS_TITLE}>
                      <h2>{BOOKMARKS_TITLE}</h2>
                      <ul>
                        {state.bookmarks.map((bookmark) => {
                          const label = bookmarkLabel(bookmark);
                          return (
                            <li key={bookmark.id}>
                              <button
                                type="button"
                                title={`${label}\n${bookmark.url}`}
                                onClick={() => void send({ action: "navigate", url: bookmark.url })}
                              >
                                <BookmarkIcon id={bookmark.id} label={label} />
                                <span className="bookmark-label">{label}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </nav>
                  )}
                </section>
              )
            )}
          </ScrollArea>
          {agent.approval ? (
            <ApprovalBar approval={agent.approval} busy={agentBusy} send={sendAgent} />
          ) : state.downloads.length > 0 ? (
            <DownloadBar downloads={state.downloads} send={(command) => void send(command)} />
          ) : null}
          {state.devtoolsVisible && (
            <NetworkPanel
              tabId={state.activeId}
              onClose={() => void send({ action: "devtools", visible: false })}
            />
          )}
        </div>
        {state.agentVisible && <AgentPanel agent={agent} busy={agentBusy} send={sendAgent} />}
      </main>
      {menu !== null && menuGroups.length > 0 ? (
        <Menu
          key={menu.kind}
          label={menu.kind === "tab" ? TAB_MENU : BROWSER_MENU}
          point={menu.point}
          groups={menuGroups}
          onArea={setOverlay}
          onAction={runMenuAction}
          onClose={closeMenu}
        >
          {menu.kind === "browser" ? (
            <div className="menu-zoom" role="group" aria-label={ZOOM_LABEL}>
              <span className="menu-label">{ZOOM_LABEL}</span>
              <IconButton
                path={mdiMinus}
                label={ZOOM_OUT}
                disabled={!active?.url}
                onClick={() => run({ action: "zoom", step: "out" })}
              />
              <button
                type="button"
                className="zoom-value"
                title={ZOOM_RESET}
                disabled={!active?.url}
                onClick={() => run({ action: "zoom", step: "reset" })}
              >
                {zoomValue(active?.zoom ?? 100)}
              </button>
              <IconButton
                path={mdiPlus}
                label={ZOOM_IN}
                disabled={!active?.url}
                onClick={() => run({ action: "zoom", step: "in" })}
              />
            </div>
          ) : null}
        </Menu>
      ) : null}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<BrowserApp />);
