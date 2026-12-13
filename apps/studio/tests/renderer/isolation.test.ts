import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

const shell = resolve("apps/studio/src-tauri");
const source = readFileSync(resolve(shell, "isolation/index.js"), "utf8");
const filter = runInNewContext(`${source}\nglobalThis.__TAURI_ISOLATION_HOOK__;`) as (
  payload: unknown,
) => unknown;

test("isolation forwards every command granted to an application webview", () => {
  const capabilities = resolve(shell, "capabilities");
  for (const file of readdirSync(capabilities).filter((name) => name.endsWith(".json"))) {
    const capability = JSON.parse(readFileSync(resolve(capabilities, file), "utf8")) as {
      permissions: string[];
    };
    for (const permission of capability.permissions) {
      if (permission.startsWith("core:event:")) {
        const action = permission.replace("core:event:allow-", "");
        const payload = {
          cmd: `plugin:event|${action}`,
          payload: { event: "tauri://drag-drop", target: { kind: "Webview", label: "studio" } },
        };
        expect(filter(payload)).toBe(payload);
        continue;
      }
      const command = permission.replace(/^allow-/, "").replaceAll("-", "_");
      const payload = { cmd: command, callback: 1, error: 2, payload: {} };
      expect(filter(payload)).toBe(payload);
    }
  }
});

test("event listening is limited to file drops on Studio", () => {
  const request = (event: string, label: string) => ({
    cmd: "plugin:event|listen",
    payload: { event, target: { kind: "Webview", label } },
  });
  expect(() => filter(request("tauri://drag-drop", "browser-ui"))).toThrow();
  expect(() => filter(request("tauri://webview-created", "studio"))).toThrow();
});

test("isolation forwards channel fetches for streamed host state", () => {
  const payload = { cmd: "plugin:__TAURI_CHANNEL__|fetch", payload: { id: 1 } };
  expect(filter(payload)).toBe(payload);
});

test.each([null, undefined, "computer_subscribe", {}, { cmd: "unknown_command" }])(
  "isolation rejects unrecognised payload %j",
  (payload) => {
    expect(() => filter(payload)).toThrow();
  },
);
