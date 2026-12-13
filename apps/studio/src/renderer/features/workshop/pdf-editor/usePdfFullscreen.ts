import { useEffect, useState } from "react";
import { createFullscreenQueue } from "../../../app/windowFrame";

// WebView2's DOM fullscreen can leave the native window at its maximized work-area size.
const setFullscreen = createFullscreenQueue((channel) => window.zvs.call(channel, undefined));

export default function usePdfFullscreen(hasDocument: boolean) {
  const [expanded, setExpanded] = useState(false);
  if (!hasDocument && expanded) setExpanded(false);
  useEffect(() => {
    if (!expanded || !hasDocument) return;
    void setFullscreen(true);
    const key = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector('[role="dialog"],[role="menu"]')
      )
        setExpanded(false);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      void setFullscreen(false);
    };
  }, [expanded, hasDocument]);
  return { expanded: expanded && hasDocument, toggle: () => setExpanded((value) => !value) };
}
