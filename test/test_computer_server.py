"""Exercise the bundled sidecar without capturing a screen or sending input."""

import runpy
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch


SCRIPT = Path(__file__).resolve().parents[1] / "crates/zvs-host/skills/computer-use/scripts/computer_server.py"


class DesktopTest(unittest.TestCase):
    def setUp(self):
        modules = {name: MagicMock() for name in ("_win", "_uia", "_icons", "PIL", "mss")}
        with patch.dict(sys.modules, modules):
            server = runpy.run_path(str(SCRIPT))
        self.win = modules["_win"]
        self.win.foreground_window.return_value = 10
        self.win.window_at.return_value = 10
        self.win.describe.side_effect = lambda hwnd: {"pid": 1, "hwnd": hwnd, "exe": "test.exe"}
        modules["_uia"].walk.side_effect = lambda *_: ([{"rect": (20, 40, 60, 80)}], False)
        modules["mss"].MSS.return_value.monitors = [
            {}, {"left": 0, "top": 0, "width": 2560, "height": 1600}
        ]
        self.desktop = server["Desktop"]()
        self.refused = server["Refused"]

    def inspect(self):
        return self.desktop.inspect({"allowed": ["test.exe"]})["elements"][0]["ref"]

    def test_refs_expire_on_reinspection_or_window_change(self):
        old = self.inspect()
        ref = self.inspect()
        self.assertEqual(self.desktop.point({"ref": ref}), (40, 60))
        with self.assertRaises(self.refused):
            self.desktop.point({"ref": old})
        self.win.window_at.return_value = 11
        with self.assertRaises(self.refused):
            self.desktop.point({"ref": ref})
        self.win.window_at.return_value = 10
        self.win.foreground_window.return_value = 11
        with self.assertRaises(self.refused):
            self.desktop.point({"ref": ref})

    def test_drag_probes_both_scaled_endpoints_even_if_xy_is_supplied(self):
        self.win.window_at.side_effect = [10, 11, 10, 11]
        for extra in ({}, {"x": 99, "y": 99}):
            drag = {"type": "drag", "path": [[1, 2], [3, 4], [5, 6]], **extra}
            target = self.desktop.probe({"actions": [drag]})["targets"][0]
            self.assertEqual((target["window"]["hwnd"], target["end"]["hwnd"]), (10, 11))
        self.assertEqual([c.args for c in self.win.window_at.call_args_list], [(2, 4), (10, 12)] * 2)


if __name__ == "__main__":
    unittest.main()
