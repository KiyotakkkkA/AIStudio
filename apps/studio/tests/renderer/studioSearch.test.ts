import { describe, expect, it, vi } from "vitest";
import {
  findStudioResults,
  recentResults,
  loadSearchSources,
  type SearchEntry,
} from "../../src/renderer/app/studioSearchModel";
import { appSearchPages } from "../../src/renderer/app/studioSearchSources";
import {
  SETTING_ENTRIES,
  searchSettings,
} from "../../src/renderer/features/preferences/settingsIndex";

function tool(key: string, label: string, aliases: readonly string[] = []): SearchEntry {
  return { key, kind: "tool", label, aliases, target: { type: "route", path: "/tools" } };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe("studio search", () => {
  it("keeps files and commands in their own modes and tolerates transposed letters", () => {
    const file: SearchEntry = { ...tool("file", "example.ts"), kind: "file" };
    const action: SearchEntry = { ...tool("action", "Example"), kind: "action" };
    const entries = [file, action];
    expect(findStudioResults(">", entries)).toEqual([action]);
    expect(findStudioResults("@exampel", entries)).toEqual([file]);
    expect(findStudioResults("example", entries).some((item) => item.kind === "file")).toBe(false);
    expect(recentResults(["missing", "file"], entries)).toEqual([file]);
  });
  it("ranks exact names before prefixes, substrings and aliases", () => {
    const entries = [
      tool("alias", "Вызов", ["перенос"]),
      tool("substring", "Быстрый перенос"),
      tool("prefix", "Перенос файлов"),
      tool("exact", "Перенос"),
    ];
    expect(findStudioResults(" ПЕРЕНОС ", entries).map(({ key }) => key)).toEqual([
      "exact",
      "prefix",
      "substring",
      "alias",
    ]);
    expect(findStudioResults("быстрый перенос", entries)[0]?.highlight).toEqual([0, 15]);
    expect(findStudioResults("еж", [tool("match", "Ёж")])[0]?.highlight).toEqual([0, 2]);
    expect(findStudioResults("вызов перенос", entries)[0]?.key).toBe("alias");
  });

  it("returns the existing setting reveal target and omits disabled browser navigation", () => {
    const setting = SETTING_ENTRIES[0]!;
    const existing = searchSettings(setting.label).find(({ entry }) => entry.id === setting.id)!;
    expect(
      findStudioResults(setting.label, []).find(({ key }) => key === `setting:${setting.id}`),
    ).toMatchObject({
      target: { type: "setting", id: setting.id, section: setting.section },
      highlight: [existing.start, existing.end],
    });
    expect(appSearchPages(false).some(({ key }) => key === "page:browser")).toBe(false);
    expect(appSearchPages(true).some(({ key }) => key === "page:browser")).toBe(true);
  });

  it("limits results and does not search an empty query", () => {
    const entries = Array.from({ length: 30 }, (_, i) => tool(`tool:${i}`, `Запись ${i}`));
    expect(findStudioResults("запись", entries)).toHaveLength(12);
    expect(findStudioResults("  ", entries)).toEqual([]);
  });

  it("runs sources independently and keeps partial results when one fails", async () => {
    const slow = deferred<readonly SearchEntry[]>();
    const item = tool("available", "Fast");
    const blocked = vi.fn(() => slow.promise);
    const ready = vi.fn(() => Promise.resolve([item]));
    const publish = vi.fn();
    loadSearchSources([blocked, ready], publish);
    await vi.waitFor(() =>
      expect(publish).toHaveBeenLastCalledWith({ entries: [item], pending: 1, failed: 0 }),
    );
    expect(blocked).toHaveBeenCalledOnce();
    expect(ready).toHaveBeenCalledOnce();
    slow.reject(new Error("unavailable"));
    await vi.waitFor(() =>
      expect(publish).toHaveBeenLastCalledWith({ entries: [item], pending: 0, failed: 1 }),
    );
  });

  it("does not publish results after the search closes", async () => {
    const source = deferred<readonly SearchEntry[]>();
    const publish = vi.fn();
    const dispose = loadSearchSources([() => source.promise], publish);
    dispose();
    source.resolve([tool("late", "Late")]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(publish).toHaveBeenCalledOnce();
  });
});
