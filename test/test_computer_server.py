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
        self.uia = modules["_uia"]
        self.rect = (20, 40, 60, 80)
        self.name = "Save"
        self.owner = 10
        self.uia.walk.side_effect = lambda *_: (
            [
                {
                    "rect": self.rect,
                    "role": "button",
                    "name": self.name,
                    "states": [],
                    "hwnd": self.owner,
                    "control": "control",
                }
            ],
            False,
        )
        self.uia.live.side_effect = lambda _: {"role": "button", "name": self.name, "rect": self.rect}
        self.uia.focused_password.return_value = False
        self.uia.is_password.return_value = False
        self.uia.set_value.return_value = ""
        self.win.popups_of.return_value = []
        modules["mss"].MSS.return_value.monitors = [
            {}, {"left": 0, "top": 0, "width": 2560, "height": 1600}
        ]
        self.desktop = server["Desktop"]()
        self.refused = server["Refused"]
        self.pieces = server["text_pieces"]
        self.params = {"allowed": ["test.exe"]}
        self.desktop.settle = lambda _: None
        clock = patch("time.sleep")
        clock.start()
        self.addCleanup(clock.stop)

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

    def test_drag_probes_both_scaled_endpoints(self):
        self.win.window_at.side_effect = [10, 11]
        drag = {"type": "drag", "path": [[1, 2], [3, 4], [5, 6]]}
        target = self.desktop.probe({"actions": [drag]})["targets"][0]
        self.assertEqual((target["window"]["hwnd"], target["end"]["hwnd"]), (10, 11))
        self.assertEqual([c.args for c in self.win.window_at.call_args_list], [(2, 4), (10, 12)])

    def test_move_checks_hover_window_before_sending_input(self):
        move = {"type": "move", "target": {"x": 1, "y": 2}}
        target = self.desktop.probe({"actions": [move]})["targets"][0]
        self.assertEqual(target["window"]["hwnd"], 10)
        with self.assertRaises(self.refused):
            self.desktop.perform(move, {"allowed": []})
        self.win.move_to.assert_not_called()
        self.desktop.perform(move, {"allowed": ["test.exe"]})
        self.win.move_to.assert_called_once_with(2, 4)

    def act(self, *actions):
        return self.desktop.act({**self.params, "actions": list(actions)})

    def code(self, call):
        with self.assertRaises(self.refused) as caught:
            call()
        return caught.exception.code

    def test_refs_follow_a_moved_element_and_reject_a_changed_one(self):
        ref = self.inspect()
        self.rect = (120, 140, 160, 180)
        self.assertEqual(self.desktop.point({"ref": ref}), (140, 160))
        self.name = "Delete"
        self.assertEqual(self.code(lambda: self.desktop.point({"ref": ref})), "bad_ref")
        self.uia.live.side_effect = lambda _: None
        self.assertEqual(self.code(lambda: self.desktop.point({"ref": ref})), "bad_ref")

    def test_popup_elements_are_listed_and_usable_while_the_window_is_in_front(self):
        self.win.popups_of.return_value = [77]
        self.owner = 77
        listed = self.desktop.inspect(self.params)["elements"][0]
        self.assertEqual(self.uia.walk.call_args.args[0], [77, 10])
        self.assertIn("popup", listed["states"])
        self.win.window_at.return_value = 77
        self.assertEqual(self.desktop.point({"ref": listed["ref"]}), (40, 60))

    def test_typing_stops_when_focus_moves_into_a_password_field(self):
        self.uia.focused_password.side_effect = [False, True]
        reply = self.act({"type": "type", "text": "user\tsecret"})
        self.assertEqual((reply["error"], reply["typed"], reply["done"]), ("password", 5, []))
        self.assertEqual([c.args[0] for c in self.win.type_text.call_args_list], ["user", "\t"])

    def test_an_unknown_focus_blocks_typing_and_editing_keys(self):
        self.uia.focused_password.return_value = None
        self.assertEqual(self.act({"type": "type", "text": "a"})["error"], "focus_unknown")
        self.assertEqual(self.act({"type": "key", "keys": "ctrl+v"})["error"], "focus_unknown")
        self.win.type_text.assert_not_called()
        self.win.press_combo.assert_not_called()

    def test_a_password_field_accepts_only_leaving_keys(self):
        self.uia.focused_password.return_value = True
        for keys in ("a", "ctrl+c", "backspace"):
            self.assertEqual(self.act({"type": "key", "keys": keys})["error"], "password")
        self.win.press_combo.assert_not_called()
        reply = self.act(*({"type": "key", "keys": keys} for keys in ("Tab", "shift+tab", "enter", "Esc")))
        self.assertNotIn("error", reply)
        self.assertEqual(self.win.press_combo.call_count, 4)

    def test_a_window_change_stops_the_batch_and_keeps_the_progress(self):
        self.win.foreground_window.side_effect = [10, 11]
        self.win.describe.side_effect = lambda hwnd: {"pid": 1, "exe": "test.exe" if hwnd == 10 else "other.exe"}
        reply = self.act({"type": "type", "text": "a"}, {"type": "type", "text": "b"})
        self.assertEqual((reply["error"], len(reply["done"]), reply["failed"]), ("not_allowed", 1, 1))

    def test_long_text_is_rechecked_in_pieces(self):
        self.assertEqual([len(piece) for piece in self.pieces("a" * 450 + "\r\nb")], [200, 200, 50, 1, 1])

    def test_invoke_and_set_value_check_the_element_first(self):
        target = {"ref": self.inspect()}
        value = {"type": "set_value", "target": target, "text": "x"}
        self.assertNotIn("error", self.act({"type": "invoke", "target": target}, value))
        self.uia.invoke.assert_called_once_with("control")
        self.uia.set_value.assert_called_once_with("control", "x")
        for secret, code in ((True, "password"), (None, "focus_unknown")):
            self.uia.is_password.return_value = secret
            self.assertEqual(self.act(value)["error"], code)
        self.uia.is_password.return_value = False
        self.uia.set_value.return_value = "read_only"
        self.assertEqual(self.act(value)["error"], "read_only")
        self.uia.invoke.return_value = False
        self.assertEqual(self.act({"type": "invoke", "target": target})["error"], "unsupported")
        self.uia.enabled.return_value = False
        self.assertEqual(self.act({"type": "invoke", "target": target})["error"], "disabled")
        self.params = {"allowed": []}
        self.assertEqual(self.act({"type": "invoke", "target": target})["error"], "not_allowed")

    def test_probe_names_the_element_for_the_approval(self):
        target = {"ref": self.inspect()}
        found = self.desktop.probe({"actions": [{"type": "invoke", "target": target}]})["targets"][0]
        self.assertEqual((found["window"]["hwnd"], found["name"]), (10, "Save"))

    def test_an_unknown_key_is_named(self):
        self.win.parse_combo.side_effect = ValueError("unknown key: foo")
        reply = self.act({"type": "key", "keys": "foo"})
        self.assertEqual((reply["error"], reply["message"]), ("bad_key", "unknown key: foo"))

    def test_launch_reports_focus_title_and_the_app_name(self):
        self.win.top_windows.return_value = [10, 12]
        self.win.window_title.side_effect = lambda hwnd: {10: "First", 12: "Report"}[hwnd]
        self.win.focus_window.return_value = False
        opened = self.desktop.launch({"exe": "test.exe", "title": "report"})
        self.assertEqual((opened["window"]["hwnd"], opened["focused"]), (12, False))
        self.assertEqual(self.code(lambda: self.desktop.launch({"exe": "test.exe", "title": "zzz"})), "no_match")
        self.win.shell_open.return_value = False
        with self.assertRaises(self.refused) as caught:
            self.desktop.launch({"exe": "missing.exe"})
        self.assertEqual(caught.exception.details, {"exe": "missing.exe"})


if __name__ == "__main__":
    unittest.main()
