import "./style.css";

import { type BootProgress, describeProgress } from "./bootProgress";

declare const __ZVS_APP_ENV__: Readonly<{ ZVS_APP_VERSION: string }>;

declare global {
  interface Window {
    bootProgress?: (progress: BootProgress) => void;
  }
}

const icon = document.querySelector<HTMLImageElement>("#icon");
if (icon) icon.src = new URL("../../src-tauri/icons/128x128.png", import.meta.url).href;
const version = document.getElementById("version");
if (version) version.textContent = __ZVS_APP_ENV__.ZVS_APP_VERSION;
const step = document.getElementById("step");
const percent = document.getElementById("percent");
const bar = document.querySelector<HTMLProgressElement>("#bar");
const label = document.getElementById("label");
const amount = document.getElementById("amount");

window.bootProgress = (progress) => {
  const view = describeProgress(progress);
  if (step) step.textContent = view.step;
  if (label && label.textContent !== view.label) label.textContent = view.label;
  if (bar) bar.value = view.percent;
  if (percent) percent.textContent = `${view.percent.toLocaleString("ru-RU")}\u202f%`;
  if (amount) amount.textContent = view.amount;
};
