import { expect, it } from "vitest";
import { diffRows, fileTree } from "../../src/renderer/features/chat/git/gitModel";
import { panelLayout, type Tool } from "../../src/renderer/features/chat/panelLayout";

it("groups files by directory without treating names as object properties", () => {
  const file = { path: "src/constructor/test.ts", added: 1, removed: 0, patch: null };
  const tree = fileTree([file, { ...file, path: "README.md" }]);
  expect(tree.folders.get("src")?.folders.get("constructor")?.files).toEqual([file]);
  expect(tree.files[0]?.path).toBe("README.md");
});
it("aligns replacements and preserves line numbers across omitted context", () => {
  const rows = diffRows("--- a/x\n+++ b/x\n@@ -1,2 +1,3 @@\n-a\n+b\n+c\n d\n@@ -6 +7 @@\n-e\n");
  expect(rows).toEqual([
    { left: { number: 1, text: "a" }, right: { number: 1, text: "b" } },
    { right: { number: 2, text: "c" } },
    { context: true, left: { number: 2, text: "d" }, right: { number: 3, text: "d" } },
    { gap: 3 },
    { left: { number: 6, text: "e" } },
  ]);
});
it("places all panels alongside the terminal", () => {
  const tools: Tool[] = ["files", "context", "notes", "browser", "git", "terminal"];
  const { boxes } = panelLayout(
    { left: 0, top: 0, width: 1600, height: 960 },
    tools,
    [],
    {},
    820,
    200,
  );
  for (const tool of tools) expect(boxes.get(tool)?.height).toBeGreaterThan(0);
});
