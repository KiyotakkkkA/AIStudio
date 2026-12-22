import { useEffect, useState } from "react";
import type { RootStore } from "../stores/RootStore";
import type { SearchEntry } from "./studioSearchModel";
import { listWorkspaceFiles } from "./studioSearchSources";

export function usePaletteResults(store: RootStore, text: string, inChat: boolean) {
  const fileMode = text.startsWith("@");
  const commands = text.startsWith(">");
  const owner = fileMode && inChat ? store.chat.explorerOwner : null;
  const folder = owner ? store.chat.workingFolder : null;
  const [history, setHistory] = useState<{ text: string; ids: Set<string>; failed: boolean }>();
  const [files, setFiles] = useState<{ entries: SearchEntry[]; partial: boolean; done: boolean }>();
  const historyQuery = !commands && !fileMode && text.length >= 2 && text.length <= 200 ? text : "";
  useEffect(() => {
    if (!historyQuery) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      void store.ipc.call("chat.conversations.search", { query: historyQuery }).then(
        (ids) => {
          if (!disposed)
            setHistory({ text: historyQuery, ids: new Set<string>(ids), failed: false });
        },
        () => {
          if (!disposed) setHistory({ text: historyQuery, ids: new Set(), failed: true });
        },
      );
    }, 200);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      setHistory(undefined);
    };
  }, [store, historyQuery]);
  useEffect(() => {
    if (!owner || !folder) return;
    const controller = new AbortController();
    void listWorkspaceFiles(store, controller.signal, (entries, partial) =>
      setFiles({ entries, partial, done: false }),
    ).then(() => {
      if (!controller.signal.aborted) setFiles((current) => current && { ...current, done: true });
    });
    return () => {
      controller.abort();
      setFiles(undefined);
    };
  }, [store, owner, folder]);
  return {
    fileMode,
    commands,
    folder,
    files,
    history: history?.text === text ? history : undefined,
    historyQuery,
  };
}
