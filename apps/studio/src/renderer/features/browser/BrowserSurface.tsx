import { observer } from "mobx-react-lite";
import { useLayoutEffect, useRef, useState } from "react";
import { interfaceZoom } from "../preferences/preferencesPresentation";
import { useStore } from "../../stores/useStore";
import { BROWSER_AREA, BROWSER_MOUNT_FAILED } from "./browserCopy";

export default observer(function BrowserSurface({
  suspended = false,
  compact = false,
  position,
  className = "",
}: {
  readonly suspended?: boolean;
  readonly compact?: boolean;
  readonly position?: string;
  readonly className?: string;
}) {
  const { ui } = useStore();
  const zoom = interfaceZoom(ui.fontSize);
  const { backgroundBlur } = ui;
  const hidden = suspended;
  const panel = useRef<HTMLDivElement>(null);
  const sync = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    sync.current?.();
  }, [position]);
  const [error, setError] = useState(false);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element || hidden) return;
    let disposed = false;
    const update = () => {
      const rect = element.getBoundingClientRect();
      const region = {
        x: rect.x * zoom,
        y: rect.y * zoom,
        width: rect.width * zoom,
        height: rect.height * zoom,
        compact,
        backgroundBlur,
      };
      void window.zvs.call("browser.mount", region).catch(() => {
        if (!disposed) setError(true);
      });
    };
    sync.current = update;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    update();
    return () => {
      sync.current = null;
      disposed = true;
      observer.disconnect();
      window.removeEventListener("resize", update);
      void window.zvs.call("browser.hide", undefined).catch(() => undefined);
    };
  }, [zoom, hidden, compact, backgroundBlur]);
  return (
    <div ref={panel} className={`relative min-h-0 flex-1 ${className}`} aria-label={BROWSER_AREA}>
      {error && (
        <p role="alert" className="p-5 text-err">
          {BROWSER_MOUNT_FAILED}
        </p>
      )}
    </div>
  );
});
