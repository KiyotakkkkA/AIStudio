const allowed = new Set([
  "ipc_call",
  "events_subscribe",
  "browser_command",
  "browser_subscribe",
  "computer_command",
  "computer_subscribe",
  "computer_pointer",
  "plugin:__TAURI_CHANNEL__|fetch",
]);

globalThis.__TAURI_ISOLATION_HOOK__ = (payload) => {
  if (payload !== null && typeof payload === "object" && allowed.has(payload.cmd)) return payload;
  if (payload?.payload?.event === "tauri://drag-drop") {
    if (
      payload.cmd === "plugin:event|listen" &&
      payload.payload.target?.kind === "Webview" &&
      payload.payload.target.label === "studio"
    )
      return payload;
    if (payload.cmd === "plugin:event|unlisten") return payload;
  }
  throw new Error("Blocked by the isolation pattern");
};
