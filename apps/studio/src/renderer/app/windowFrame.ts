export type WindowChannel =
  | "window.state"
  | "window.minimize"
  | "window.toggleMaximize"
  | "window.enterFullscreen"
  | "window.exitFullscreen"
  | "window.close"
  | "window.drag";

export function readMaximized(response: unknown): boolean | undefined {
  if (typeof response !== "object" || response === null) return undefined;
  const maximized = (response as { maximized?: unknown }).maximized;
  return typeof maximized === "boolean" ? maximized : undefined;
}

// Keep rapid toggles and route cleanup ordered across asynchronous shell calls.
export function createFullscreenQueue(send: (channel: WindowChannel) => Promise<unknown>) {
  let pending = Promise.resolve();
  return (enabled: boolean) => {
    pending = pending
      .then(() => send(enabled ? "window.enterFullscreen" : "window.exitFullscreen"))
      .then(
        () => undefined,
        () => undefined,
      );
    return pending;
  };
}
