import { useEffect, useRef, useState } from "react";
import type { BrowserCommand, BrowserTab } from "@zvs/shared";
import { mdiClose, mdiPlus, mdiVolumeHigh, mdiVolumeOff, mdiWeb } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import Icon from "./Icon";
import type { MenuPoint } from "./menus";
import {
  CLOSE_TAB,
  MUTE_TAB,
  NEW_TAB,
  TABS_LABEL,
  UNMUTE_TAB,
  closeTabLabel,
  tabHint,
} from "./tabCopy";
import { useIcon } from "./useIcon";

interface TabStripProps {
  readonly tabs: readonly BrowserTab[];
  readonly activeId: string | null;
  readonly menuId: string | null;
  readonly send: (command: BrowserCommand) => void;
  readonly onNewTab: () => void;
  readonly onMenu: (id: string, point: MenuPoint) => void;
}

const MIDDLE_BUTTON = 1;

function TabGlyph({ tab }: { readonly tab: BrowserTab }) {
  const [source, clear] = useIcon("tabIcon", tab.id, tab.iconRevision);
  if (tab.loading) return <span className="spinner" />;
  if (source === null) return <Icon path={mdiWeb} size={15} />;
  return <img src={source} alt="" width={16} height={16} draggable={false} onError={clear} />;
}

export default function TabStrip({
  tabs,
  activeId,
  menuId,
  send,
  onNewTab,
  onMenu,
}: TabStripProps) {
  const active = useRef<HTMLDivElement>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  return (
    <ScrollArea
      orientation="horizontal"
      showScrollbar={false}
      className="tabs"
      role="tablist"
      aria-label={TABS_LABEL}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === activeId;
        const classes = [
          "tab",
          selected ? "active" : "",
          tab.pinned ? "pinned" : "",
          tab.id === menuId ? "menu-open" : "",
          dropIndex === index ? "drop-target" : "",
        ];
        return (
          <div
            className={classes.filter(Boolean).join(" ")}
            key={tab.id}
            ref={selected ? active : undefined}
            draggable
            onContextMenu={(event) => {
              event.preventDefault();
              const box = event.currentTarget.getBoundingClientRect();
              const pointer = event.clientX !== 0 || event.clientY !== 0;
              onMenu(
                tab.id,
                pointer ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom },
              );
            }}
            onMouseDown={(event) => {
              if (event.button === MIDDLE_BUTTON) event.preventDefault();
            }}
            onAuxClick={(event) => {
              if (event.button === MIDDLE_BUTTON) send({ action: "close", id: tab.id });
            }}
            onDragStart={(event) => event.dataTransfer.setData("text/plain", tab.id)}
            onDragOver={(event) => {
              event.preventDefault();
              setDropIndex(index);
            }}
            onDragLeave={() => setDropIndex(null)}
            onDragEnd={() => setDropIndex(null)}
            onDrop={(event) => {
              event.preventDefault();
              setDropIndex(null);
              const id = event.dataTransfer.getData("text/plain");
              if (tabs.some((item) => item.id === id)) send({ action: "reorder", id, index });
            }}
          >
            <button
              type="button"
              className="tab-title"
              role="tab"
              aria-selected={selected}
              aria-label={tab.title}
              title={tabHint(tab)}
              onClick={() => send({ action: "switch", id: tab.id })}
              onKeyDown={(event) => {
                if (!event.altKey || !event.shiftKey) return;
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                const next = index + (event.key === "ArrowLeft" ? -1 : 1);
                if (next >= 0 && next < tabs.length)
                  send({ action: "reorder", id: tab.id, index: next });
              }}
            >
              <span className="tab-glyph" aria-hidden="true">
                <TabGlyph tab={tab} />
              </span>
              {tab.pinned ? null : <span className="tab-text">{tab.title}</span>}
            </button>
            {tab.muted || tab.audible ? (
              <button
                type="button"
                className="tab-audio"
                aria-label={tab.muted ? UNMUTE_TAB : MUTE_TAB}
                title={tab.muted ? UNMUTE_TAB : MUTE_TAB}
                onClick={() => send({ action: "tabMute", id: tab.id, muted: !tab.muted })}
              >
                <Icon path={tab.muted ? mdiVolumeOff : mdiVolumeHigh} size={13} />
              </button>
            ) : null}
            {tab.pinned ? null : (
              <button
                type="button"
                className="tab-close"
                aria-label={closeTabLabel(tab.title)}
                title={CLOSE_TAB}
                onClick={() => send({ action: "close", id: tab.id })}
              >
                <Icon path={mdiClose} size={14} />
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="new-tab"
        aria-label={NEW_TAB}
        title={`${NEW_TAB} (Ctrl+T)`}
        onClick={onNewTab}
      >
        <Icon path={mdiPlus} />
      </button>
    </ScrollArea>
  );
}
