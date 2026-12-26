import time

import uiautomation as auto

ELEMENTS_MAX = 250
DEPTH_MAX = 40
BUDGET_SECONDS = 4.0
NAME_CHARS = 120
VALUE_CHARS = 200

ACTIONABLE = {
    "button",
    "edit",
    "checkbox",
    "combobox",
    "hyperlink",
    "listitem",
    "menuitem",
    "radiobutton",
    "tabitem",
    "treeitem",
    "splitbutton",
    "slider",
    "spinner",
    "dataitem",
    "headeritem",
    "document",
    "text",
    "image",
}


TOGGLED = {"checkbox", "radiobutton"}
SELECTED = {"listitem", "tabitem", "treeitem", "dataitem"}
EXPANDED = {"combobox", "treeitem", "menuitem", "splitbutton"}
EXPAND_COLLAPSED = 0
EXPAND_EXPANDED = 1
INVOKE_ORDER = ["InvokePattern", "TogglePattern", "SelectionItemPattern", "ExpandCollapsePattern"]
INVOKE_FIRST = {
    "checkbox": "TogglePattern",
    "radiobutton": "SelectionItemPattern",
    "tabitem": "SelectionItemPattern",
    "listitem": "SelectionItemPattern",
    "treeitem": "SelectionItemPattern",
    "dataitem": "SelectionItemPattern",
    "combobox": "ExpandCollapsePattern",
}


def role_of(control) -> str:
    name = control.ControlTypeName or ""
    if name.endswith("Control"):
        name = name[: -len("Control")]
    return name.lower()


def printable(char: str) -> bool:
    code = ord(char)
    return not (0xE000 <= code <= 0xF8FF or code in (0x200E, 0x200F, 0x200B, 0xFEFF))


def short(text: str, limit: int) -> str:
    collapsed = " ".join("".join(filter(printable, text or "")).split())
    return collapsed if len(collapsed) <= limit else collapsed[:limit] + "…"


def is_password(control) -> bool | None:
    try:
        return bool(control.IsPassword)
    except Exception:
        return None


def pattern_of(control, name: str):
    try:
        return control.GetPattern(getattr(auto.PatternId, name))
    except Exception:
        return None


def value_of(control, role: str) -> str:
    if role not in {"edit", "combobox", "document", "spinner", "slider"}:
        return ""
    if is_password(control) is not False:
        return ""
    try:
        pattern = pattern_of(control, "ValuePattern")
        return short(pattern.Value or "", VALUE_CHARS) if pattern else ""
    except Exception:
        return ""


def choice_of(control, role: str) -> list:
    try:
        toggle = pattern_of(control, "TogglePattern") if role in TOGGLED else None
        if toggle:
            return ["checked"] if toggle.ToggleState == 1 else []
        selection = pattern_of(control, "SelectionItemPattern")
        if selection and selection.IsSelected:
            return ["checked" if role in TOGGLED else "selected"]
    except Exception:
        pass
    return []


def state_of(control, role: str) -> list:
    states = []
    try:
        if not control.IsEnabled:
            states.append("disabled")
    except Exception:
        pass
    if role in TOGGLED or role in SELECTED:
        states.extend(choice_of(control, role))
    if role in EXPANDED:
        try:
            pattern = pattern_of(control, "ExpandCollapsePattern")
            state = pattern.ExpandCollapseState if pattern else None
            if state == EXPAND_COLLAPSED:
                states.append("collapsed")
            elif state == EXPAND_EXPANDED:
                states.append("expanded")
        except Exception:
            pass
    try:
        if control.HasKeyboardFocus:
            states.append("focused")
    except Exception:
        pass
    if is_password(control) is True:
        states.append("password")
    return states


def children(control) -> list:
    found = []
    try:
        child = control.GetFirstChildControl()
        while child is not None:
            found.append(child)
            child = child.GetNextSiblingControl()
    except Exception:
        pass
    return found


def root_of(hwnd: int):
    try:
        return auto.ControlFromHandle(hwnd)
    except Exception:
        return None


def walk(hwnds: list, bounds, query: str, role: str) -> tuple[list, bool]:
    roots = [(root, 0, hwnd) for hwnd in hwnds if (root := root_of(hwnd)) is not None]
    deadline = time.monotonic() + BUDGET_SECONDS
    needle = query.strip().lower()
    wanted = role.strip().lower()
    elements = []
    truncated = False
    stack = list(reversed(roots))
    while stack:
        if time.monotonic() > deadline or len(elements) >= ELEMENTS_MAX:
            truncated = True
            break
        control, depth, hwnd = stack.pop()
        try:
            rect = control.BoundingRectangle
            offscreen = control.IsOffscreen
        except Exception:
            continue
        kind = role_of(control)
        name = short(control.Name or "", NAME_CHARS)
        width = rect.right - rect.left
        height = rect.bottom - rect.top
        visible = not offscreen and width > 1 and height > 1 and bounds(rect)
        if visible and kind in ACTIONABLE and (name or kind in {"edit", "document", "combobox"}):
            haystack = f"{name} {control.AutomationId or ''}".lower()
            if (not needle or needle in haystack) and (not wanted or wanted == kind):
                elements.append(
                    {
                        "role": kind,
                        "name": name,
                        "value": value_of(control, kind),
                        "states": state_of(control, kind),
                        "rect": (rect.left, rect.top, rect.right, rect.bottom),
                        "password": is_password(control) is True,
                        "hwnd": hwnd,
                        "control": control,
                    }
                )
        if depth < DEPTH_MAX and (visible or kind in {"window", "pane", "group", "custom"}):
            for child in reversed(children(control)):
                stack.append((child, depth + 1, hwnd))
    return elements, truncated


def live(control) -> dict | None:
    try:
        rect = control.BoundingRectangle
        if control.IsOffscreen or rect.right - rect.left <= 1 or rect.bottom - rect.top <= 1:
            return None
        return {
            "role": role_of(control),
            "name": short(control.Name or "", NAME_CHARS),
            "rect": (rect.left, rect.top, rect.right, rect.bottom),
        }
    except Exception:
        return None


def enabled(control) -> bool:
    try:
        return bool(control.IsEnabled)
    except Exception:
        return False


def invoke(control) -> bool:
    role = role_of(control)
    first = INVOKE_FIRST.get(role)
    order = ([first] if first else []) + [name for name in INVOKE_ORDER if name != first]
    for name in order:
        pattern = pattern_of(control, name)
        if not pattern:
            continue
        if name == "InvokePattern":
            pattern.Invoke(waitTime=0)
        elif name == "TogglePattern":
            pattern.Toggle(waitTime=0)
        elif name == "SelectionItemPattern":
            pattern.Select(waitTime=0)
        elif pattern.ExpandCollapseState == EXPAND_EXPANDED:
            pattern.Collapse(waitTime=0)
        else:
            pattern.Expand(waitTime=0)
        return True
    return False


def set_value(control, text: str) -> str:
    pattern = pattern_of(control, "ValuePattern")
    if not pattern:
        return "unsupported"
    if pattern.IsReadOnly:
        return "read_only"
    pattern.SetValue(text, waitTime=0)
    return ""


def focused_password() -> bool | None:
    for attempt in range(3):
        if attempt:
            time.sleep(0.05)
        try:
            control = auto.GetFocusedControl()
        except Exception:
            continue
        if control is None:
            continue
        state = is_password(control)
        if state is not None:
            return state
    return None
