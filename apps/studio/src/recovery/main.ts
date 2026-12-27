import "./style.css";

declare const __ZVS_APP_ENV__: Readonly<{ ZVS_APP_VERSION: string }>;

const icon = document.querySelector<HTMLImageElement>("#icon");
if (icon) icon.src = new URL("../../src-tauri/icons/128x128.png", import.meta.url).href;
const version = document.getElementById("version");
if (version) version.textContent = __ZVS_APP_ENV__.ZVS_APP_VERSION;

const query = new URLSearchParams(window.location.search);

for (const [id, key] of [
  ["message", "message"],
  ["backups", "backups"],
] as const) {
  const element = document.getElementById(id);
  if (element) element.textContent = query.get(key) ?? "";
}
