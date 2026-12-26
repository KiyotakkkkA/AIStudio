import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import type { BrowserArea } from "@zvs/shared";
import Icon from "./Icon";
import { type MenuAction, type MenuGroup, type MenuPoint, placeMenu } from "./menus";

interface MenuProps {
  readonly label: string;
  readonly point: MenuPoint;
  readonly groups: readonly MenuGroup[];
  readonly children?: ReactNode;
  readonly onArea: (area: BrowserArea | undefined) => void;
  readonly onAction: (action: MenuAction) => void;
  readonly onClose: () => void;
}

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

export default function Menu({
  label,
  point,
  groups,
  children,
  onArea,
  onAction,
  onClose,
}: MenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onArea, onClose });
  callbacks.current = { onArea, onClose };

  useLayoutEffect(() => {
    const element = menu.current;
    if (element === null) return;
    const place = () => {
      const size = { width: element.offsetWidth, height: element.offsetHeight };
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const position = placeMenu(point, size, viewport);
      element.style.left = `${String(position.x)}px`;
      element.style.top = `${String(position.y)}px`;
      callbacks.current.onArea({ ...position, ...size });
    };
    place();
    element.focus();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  }, [point]);

  useEffect(() => {
    const previous = document.activeElement;
    const close = () => callbacks.current.onClose();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      close();
    };
    window.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      callbacks.current.onArea(undefined);
      if (previous instanceof HTMLElement && document.hasFocus()) previous.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    ];
    const step = STEPS[event.key];
    const current = items.findIndex((item) => item === document.activeElement);
    let next: number;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (step === undefined) return;
    else if (current === -1) next = step === 1 ? 0 : items.length - 1;
    else next = (current + step + items.length) % items.length;
    event.preventDefault();
    items[next]?.focus();
  }

  return (
    <div
      ref={menu}
      className="menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {groups.map((group, index) => (
        <div className="menu-group" role="group" key={group[0]?.label ?? index}>
          {group.map((item) => (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              key={item.label}
              disabled={item.disabled}
              onClick={() => {
                onClose();
                onAction(item.action);
              }}
            >
              <span className="menu-icon">
                {item.icon === undefined ? null : <Icon path={item.icon} size={15} />}
              </span>
              <span className="menu-label">{item.label}</span>
              {item.shortcut === undefined ? null : <kbd>{item.shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
      {children}
    </div>
  );
}
