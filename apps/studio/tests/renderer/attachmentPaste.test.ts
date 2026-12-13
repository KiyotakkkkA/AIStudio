import { expect, test } from "vitest";
import { shouldPasteAttachments } from "../../src/renderer/features/chat/attachmentPaste.ts";

test.each([
  [["Files"], true],
  [["text/plain", "Files"], true],
  [[], true], // Explorer file copies can expose no paste formats to the renderer.
  [["text/plain"], false],
  [["text/plain", "text/html"], false],
  [["text/uri-list"], false],
] as const)("checks whether clipboard formats %j can contain attachments", (types, expected) => {
  expect(shouldPasteAttachments({ types })).toBe(expected);
});
