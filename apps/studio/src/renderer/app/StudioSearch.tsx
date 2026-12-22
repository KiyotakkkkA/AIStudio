import {
  mdiArrowTopLeft,
  mdiBookOpenOutline,
  mdiChatOutline,
  mdiCogOutline,
  mdiKeyOutline,
  mdiLayersOutline,
  mdiMagnify,
  mdiPowerPlugOutline,
  mdiToyBrickOutline,
  mdiViewGridOutline,
  mdiWrenchOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useStore } from "../stores/useStore";
import Icon from "../ui/atoms/Icon";
import { ROUTES } from "./routes";
import {
  findStudioResults,
  loadSearchSources,
  type SearchKind,
  type SearchMatch,
} from "./studioSearchModel";
import { appSearchPages, studioSearchSources } from "./studioSearchSources";

const LABEL = "Поиск по приложению";
const KINDS: Record<SearchKind, { readonly label: string; readonly icon: string }> = {
  setting: { label: "Параметры", icon: mdiCogOutline },
  tool: { label: "Инструмент", icon: mdiWrenchOutline },
  secret: { label: "Секрет", icon: mdiKeyOutline },
  provider: { label: "Провайдер", icon: mdiLayersOutline },
  conversation: { label: "Диалог", icon: mdiChatOutline },
  skill: { label: "Навык", icon: mdiBookOpenOutline },
  plugin: { label: "Плагин", icon: mdiToyBrickOutline },
  connector: { label: "Коннектор", icon: mdiPowerPlugOutline },
  page: { label: "Раздел", icon: mdiViewGridOutline },
};
const EMPTY = { entries: [], pending: 0, failed: 0 } as const;

function ResultTitle({ label, highlight }: SearchMatch) {
  if (!highlight) return label;
  const [start, end] = highlight;
  return (
    <>
      {label.slice(0, start)}
      <mark className="rounded-sm bg-accent-soft px-px text-accent-medium">
        {label.slice(start, end)}
      </mark>
      {label.slice(end)}
    </>
  );
}

function StudioSearch() {
  const store = useStore();
  const navigate = useNavigate();
  const { key: locationKey, pathname } = useLocation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const activeRow = useRef<HTMLButtonElement>(null);
  const [session, setSession] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeKey, setActiveKey] = useState<string>();
  const [snapshot, setSnapshot] =
    useState<Parameters<Parameters<typeof loadSearchSources>[1]>[0]>(EMPTY);
  const focused = session === locationKey;
  const expanded = focused && query.trim().length > 0;
  const browserEnabled = store.browserSettings.enabled;
  const entries = useMemo(
    () => [...appSearchPages(browserEnabled), ...snapshot.entries],
    [browserEnabled, snapshot.entries],
  );
  const matches = useMemo(() => findStudioResults(query, entries), [query, entries]);
  const selected = matches.findIndex((match) => match.key === activeKey);
  const active = selected < 0 ? 0 : selected;
  const activeId = expanded && matches.length > 0 ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (!focused) return;
    return loadSearchSources(studioSearchSources(store), setSnapshot);
  }, [focused, store, locationKey]);

  useEffect(() => {
    const onShortcut = (event: globalThis.KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey ||
        event.code !== "KeyK"
      )
        return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    activeRow.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const close = () => {
    setSession(null);
    setQuery("");
    setActiveKey(undefined);
    setSnapshot(EMPTY);
  };

  const choose = (match: SearchMatch | undefined) => {
    if (!match) return;
    input.current?.blur();
    const target = match.target;
    if (target.type === "setting") {
      store.ui.revealPreference(target.section, target.id);
    } else if (target.type === "conversation") {
      if (pathname !== ROUTES.chat) void navigate(ROUTES.chat);
      void store.chat.open(target.id);
    } else {
      if (pathname !== target.path) void navigate(target.path);
      if (target.type === "entity") target.select();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      input.current?.blur();
      return;
    }
    if (!expanded || matches.length === 0) return;
    if (event.key === "Enter") {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next =
        (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      setActiveKey(matches[next]?.key);
    }
  };

  const status =
    snapshot.pending > 0
      ? "Загрузка результатов…"
      : snapshot.failed > 0
        ? "Часть результатов недоступна. Повторите поиск."
        : matches.length === 0
          ? "Ничего не найдено"
          : null;

  return (
    <div data-titlebar-interactive className="relative z-50 mx-2 w-64 min-w-0 shrink">
      <label className="flex h-7 items-center gap-1.5 rounded-control border border-line bg-main-850 px-2 text-main-400 focus-within:border-accent-line focus-within:bg-main-900 focus-within:text-main-200">
        <Icon path={mdiMagnify} size={15} className="flex-none" />
        <input
          ref={input}
          role="combobox"
          aria-label={LABEL}
          aria-keyshortcuts="Control+K"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={LABEL}
          value={focused ? query : ""}
          onFocus={() => setSession(locationKey)}
          onBlur={close}
          onChange={(event) => {
            setSession(locationKey);
            setQuery(event.target.value);
            setActiveKey(undefined);
          }}
          onKeyDown={onKeyDown}
          className="w-full min-w-0 flex-1 bg-transparent text-[12px] text-main-100 outline-none placeholder:text-main-400"
        />
        <kbd
          aria-hidden="true"
          className="hidden flex-none rounded border border-line px-1 font-sans text-[10px] leading-4 text-main-400 min-[560px]:block"
        >
          Ctrl K
        </kbd>
      </label>
      {expanded ? (
        <div className="absolute top-full right-0 mt-1.5 w-[min(26rem,calc(100vw-10rem))] rounded-card border border-line-strong bg-main-900 p-1.5 shadow-pop">
          <div
            id={listId}
            role="listbox"
            aria-label={LABEL}
            className="max-h-[min(24rem,calc(100vh-5rem))] overflow-y-auto overscroll-contain"
          >
            {matches.map((match, index) => {
              const kind = KINDS[match.kind];
              return (
                <button
                  key={match.key}
                  ref={index === active ? activeRow : undefined}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === active}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActiveKey(match.key)}
                  onClick={() => choose(match)}
                  className="flex min-h-9 w-full items-center gap-2 rounded-control px-2 py-1 text-left text-main-100 aria-selected:bg-main-800"
                >
                  <span className="grid size-6 flex-none place-items-center rounded-control bg-main-850 text-main-300">
                    <Icon path={kind.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
                    <ResultTitle {...match} />
                  </span>
                  <span className="max-w-[35%] truncate text-[11px] text-main-400">
                    {match.detail ?? kind.label}
                  </span>
                  <Icon
                    path={mdiArrowTopLeft}
                    size={13}
                    className={index === active ? "flex-none text-main-400" : "invisible flex-none"}
                  />
                </button>
              );
            })}
          </div>
          {status ? (
            <p role="status" className="m-0 px-2 py-2 text-[12px] text-main-400">
              {status}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default observer(StudioSearch);
