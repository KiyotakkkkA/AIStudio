import { describe, expect, it, vi } from "vitest";
import { loadIcon } from "../../src/browser-ui/loadIcon";

const BOOKMARK = { action: "bookmarkIcon", id: "bookmark-id" } as const;

describe("loadIcon", () => {
  it("requests the saved bookmark by id and decodes the host image", async () => {
    const call = vi.fn().mockResolvedValue({ mime: "image/x-icon", data: "AAABAA==" });
    const blob = await loadIcon(BOOKMARK, call);
    expect(call).toHaveBeenCalledWith("browser.command", {
      action: "bookmarkIcon",
      id: "bookmark-id",
    });
    expect(blob?.type).toBe("image/x-icon");
    expect(blob?.size).toBe(4);
  });

  it("requests a tab icon by the tab id", async () => {
    const call = vi.fn().mockResolvedValue({ mime: "image/png", data: "iVBORw==" });
    const blob = await loadIcon({ action: "tabIcon", id: "tab-id" }, call);
    expect(call).toHaveBeenCalledWith("browser.command", { action: "tabIcon", id: "tab-id" });
    expect(blob?.type).toBe("image/png");
  });

  it("falls back when the icon is missing, invalid or unavailable", async () => {
    for (const response of [
      null,
      {},
      { mime: "image/svg+xml", data: "PHN2Zz4=" },
      { mime: "image/png", data: "!" },
    ]) {
      expect(await loadIcon(BOOKMARK, vi.fn().mockResolvedValue(response))).toBeNull();
    }
    expect(await loadIcon(BOOKMARK, vi.fn().mockRejectedValue(new Error("offline")))).toBeNull();
  });
});
