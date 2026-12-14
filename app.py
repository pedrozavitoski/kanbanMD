"""kanbanMD: a Kanban board on top of a markdown file."""
from __future__ import annotations

import ctypes
import json
import os
import sys
import threading
from pathlib import Path

from kanban import autostart, config, i18n, parser, screen, single
from kanban.storage import BoardFile

BASE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
UI = BASE / "ui" / "index.html"

# DWM window attributes (Windows 11) used to color the native title bar like the app theme.
DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_BORDER_COLOR = 34
DWMWA_CAPTION_COLOR = 35
DWMWA_TEXT_COLOR = 36
THEMES = ("system", "light", "dark", "ascii", "notebook")
LANGUAGES = ("system", *i18n.SUPPORTED)
TITLEBAR = {  # COLORREF is 0x00BBGGRR; values mirror --bg / --text in ui/styles.css
    "light": {"dark": 0, "caption": 0x00F1F3F4, "text": 0x001D1E1F},
    "dark": {"dark": 1, "caption": 0x00191A1A, "text": 0x00E7EBEC},
    "ascii": {"dark": 1, "caption": 0x00000000, "text": 0x0066FF33},
    "notebook": {"dark": 0, "caption": 0x00F3FAFB, "text": 0x003F3022},
}


class App:
    def __init__(self, hidden: bool = False):
        self.cfg = config.load()
        i18n.set_language(self.cfg.get("language"))
        self.window = None
        self.tray = None
        self.hotkey = None
        self.visible = not hidden
        self.quitting = False
        self.unmax_to_full = False  # left mini mode by maximizing; un-maximize to the full size
        self.board_file = BoardFile(self._external_change)
        self._save_timer = None

    # ------------------------------------------------------------ config
    def save_cfg(self, delay: float = 0.0):
        if self._save_timer:
            self._save_timer.cancel()
        if delay:
            self._save_timer = threading.Timer(delay, lambda: config.save(self.cfg))
            self._save_timer.daemon = True
            self._save_timer.start()
        else:
            config.save(self.cfg)

    def cfg_payload(self) -> dict:
        return {**self.cfg, "autostart": autostart.is_enabled(),
                "i18n": {"lang": i18n.current(), "strings": i18n.strings()}}

    def mode(self) -> str:
        return "mini" if self.cfg["mini"] else "full"

    # ------------------------------------------------------------ JS bridge
    def push(self, fn: str, payload) -> None:
        if self.window:
            self.window.evaluate_js(f"window.mk && window.mk.{fn}({json.dumps(payload, ensure_ascii=False)})")

    def _external_change(self, text):
        if text is None:
            self.push("onFileMissing", {"file": self.cfg.get("file")})
            return
        issues = parser.validate(text)
        if any(i["level"] == "error" for i in issues):
            self.push("onExternalInvalid", {"file": self.cfg.get("file"), "issues": issues})
            return
        self.push("onExternalChange", parser.parse(text))

    # ------------------------------------------------------------ window
    def hwnd(self) -> int | None:
        try:
            return int(self.window.native.Handle.ToInt64())
        except Exception:
            return None

    def on_ui(self, fn) -> None:
        """Run fn on the window's UI thread.

        WinForms property setters (TopMost, Size, Location...) called from another thread
        send a synchronous message to the UI thread while pythonnet still holds the GIL.
        If the UI thread needs the GIL at that moment (e.g. dispatching a JS api call),
        both wait forever. Form.Invoke is a method call, so pythonnet releases the GIL
        while it waits, and fn then runs on the UI thread without any cross-thread send.
        """
        form = self.window.native if self.window else None
        if form is None:
            return
        if form.InvokeRequired:
            from System import Func, Type  # pythonnet, available once the window exists

            form.Invoke(Func[Type](fn))
        else:
            fn()

    def show(self):
        if not self.window:
            return
        self.window.show()
        self.window.restore()
        h = self.hwnd()
        if h:
            screen.ensure_visible(h)
            ctypes.windll.user32.SetForegroundWindow(h)
        self.visible = True
        self.push("onShown", None)

    def hide(self):
        if self.window:
            self.window.hide()
        self.visible = False

    def toggle_visible(self):
        self.hide() if self.visible else self.show()

    def set_on_top(self, on: bool):
        self.cfg["on_top"] = bool(on)
        if self.window:
            form = self.window.native
            self.on_ui(lambda: setattr(form, "TopMost", bool(on)))
        self.save_cfg()
        self.push("onConfig", self.cfg_payload())
        self._refresh_tray()

    def set_mini(self, on: bool, resize: bool = True):
        on = bool(on)
        if on == self.cfg["mini"]:
            return
        self.cfg["mini"] = on
        self.unmax_to_full = False
        if self.window and resize:
            self.on_ui(self.apply_bounds)
        self.save_cfg()
        self.push("onConfig", self.cfg_payload())
        self._refresh_tray()

    def apply_bounds(self):
        """Size and place the window with the saved bounds of the current mode."""
        b = self.cfg["bounds"][self.mode()]
        h = self.hwnd()
        if h and ctypes.windll.user32.IsZoomed(h):
            self.window.restore()  # a maximized window ignores resize/move
        self.window.resize(int(b["width"]), int(b["height"]))
        if b.get("x") is not None and b.get("y") is not None:
            self.window.move(int(b["x"]), int(b["y"]))
        if h:
            screen.ensure_visible(h)

    def set_theme(self, value: str):
        if value not in THEMES:
            return
        self.cfg["theme"] = value
        self.save_cfg()
        self.push("onConfig", self.cfg_payload())
        self._refresh_tray()

    def set_language(self, value: str):
        if value not in LANGUAGES:
            return
        self.cfg["language"] = value
        i18n.set_language(value)
        self.save_cfg()
        self.push("onConfig", self.cfg_payload())
        self._refresh_tray()

    def set_autostart(self, on: bool):
        autostart.set_enabled(bool(on))
        self.push("onConfig", self.cfg_payload())
        self._refresh_tray()

    def show_start(self):
        self.show()
        self.push("showStart", None)

    def open_in_editor(self):
        f = self.cfg.get("file")
        if f and Path(f).exists():
            os.startfile(f)  # noqa: S606 - opens the user's own file with its default app

    def style_window(self, theme, title: str | None = None):
        """Match the native title bar to the app theme and show the board name in it."""
        h = self.hwnd()
        if not h:
            return
        dwm = ctypes.windll.dwmapi
        if isinstance(theme, bool):  # older UI sent a dark flag
            theme = "dark" if theme else "light"
        colors = TITLEBAR.get(theme, TITLEBAR["light"])
        for attr, value in ((DWMWA_USE_IMMERSIVE_DARK_MODE, colors["dark"]),
                            (DWMWA_CAPTION_COLOR, colors["caption"]),
                            (DWMWA_BORDER_COLOR, colors["caption"]),
                            (DWMWA_TEXT_COLOR, colors["text"])):
            v = ctypes.c_int(value)
            dwm.DwmSetWindowAttribute(h, attr, ctypes.byref(v), ctypes.sizeof(v))
        if title is not None:
            form = self.window.native
            self.on_ui(lambda: setattr(form, "Text", title))

    def _refresh_tray(self):
        if self.tray:
            self.tray.refresh()

    def quit(self):
        self.quitting = True
        self.board_file.stop()
        if self.hotkey:
            self.hotkey.stop()
        if self.tray:
            self.tray.stop()
        if self.window:
            self.window.destroy()

    # ------------------------------------------------------------ window events
    def on_closing(self):
        if self.quitting:
            return True
        self.hide()
        return False  # cancel close: keep running in the tray

    def normal_state(self) -> bool:
        """False while maximized or minimized: those sizes and positions are not ones to restore."""
        h = self.hwnd()
        u = ctypes.windll.user32
        if self.unmax_to_full:  # the next normal size is still the mini one, until on_restored fixes it
            return False
        return not (h and (u.IsZoomed(h) or u.IsIconic(h)))

    def on_moved(self, x, y):
        # minimizing "moves" the window to (-32000, -32000); that is not a position to restore
        if self.visible and not screen.is_minimized_pos(x, y) and self.normal_state():
            self.cfg["bounds"][self.mode()].update(x=x, y=y)
            self.save_cfg(delay=0.8)

    def on_resized(self, width, height):
        if self.visible and width > 100 and height > 100 and self.normal_state():
            self.cfg["bounds"][self.mode()].update(width=width, height=height)
            self.save_cfg(delay=0.8)

    def on_maximized(self):
        # maximizing the narrow mini window means "show me the whole board"
        if self.cfg["mini"]:
            self.set_mini(False, resize=False)
            self.unmax_to_full = True  # Windows would restore it to the mini size

    def on_restored(self):
        if not (self.unmax_to_full and not self.cfg["mini"]):
            return

        def to_full():
            self.on_ui(self.apply_bounds)
            self.unmax_to_full = False
        # resizing inside the restore itself gets undone by Windows finishing it
        threading.Timer(0.15, to_full).start()

    def on_started(self):
        from kanban.hotkey import GlobalHotkey
        from kanban.tray import Tray

        autostart.migrate_legacy()
        autostart.repair()  # folder moved since "Start with Windows" was turned on
        h = self.hwnd()
        if h:
            screen.ensure_visible(h)  # saved position on a monitor that is gone
        self.tray = Tray(self)
        self.tray.start()
        self.hotkey = GlobalHotkey(self.cfg.get("hotkey") or "Ctrl+Alt+K", self.toggle_visible)
        if not self.hotkey.start():
            self.push("onToast", i18n.t("issues.hotkeyFailed", combo=self.hotkey.combo))


class Api:
    """Methods callable from JavaScript as window.pywebview.api.<name>()."""

    def __init__(self, app: App):
        self._app = app

    # ------------------------------------------------------------ state
    def get_state(self):
        app = self._app
        state = {"config": app.cfg_payload(), "autostart": autostart.is_enabled(), "board": None,
                 "file": app.cfg.get("file"), "missing": False, "issues": []}
        f = app.cfg.get("file")
        if f:
            if not Path(f).exists():
                state["missing"] = True
            else:
                result = self.inspect_file(f)
                state["issues"] = result["issues"]
                if result["ok"]:
                    state["board"] = parser.parse(app.board_file.open(f))
        return state

    # ------------------------------------------------------------ files
    def pick_file(self):
        w = self._app.window
        if not w:
            return None
        import webview
        res = w.create_file_dialog(webview.FileDialog.OPEN, file_types=(i18n.t("issues.fileTypeMd"), i18n.t("issues.fileTypeAll")))
        return res[0] if res else None

    def pick_folder(self):
        w = self._app.window
        if not w:
            return None
        import webview
        res = w.create_file_dialog(webview.FileDialog.FOLDER)
        return res[0] if res else None

    def inspect_file(self, path):
        p = Path(path)
        issues = []
        if p.suffix.lower() != ".md":
            issues.append({"level": "error", "line": None, "msg": i18n.t("issues.badExtension", ext=p.suffix or i18n.t("issues.noExtension"))})
        if not p.exists():
            issues.append({"level": "error", "line": None, "msg": i18n.t("issues.notFound")})
            return {"path": str(p), "ok": False, "issues": issues}
        try:
            text = p.read_bytes().decode("utf-8-sig")
        except UnicodeDecodeError as e:
            issues.append({"level": "error", "line": None,
                           "msg": i18n.t("issues.notUtf8", pos=e.start)})
            return {"path": str(p), "ok": False, "issues": issues, "fixable": False}
        except OSError as e:
            issues.append({"level": "error", "line": None, "msg": i18n.t("issues.readError", error=e.strerror)})
            return {"path": str(p), "ok": False, "issues": issues, "fixable": False}
        issues += parser.validate(text)
        ok = not any(i["level"] == "error" for i in issues)
        return {"path": str(p), "ok": ok, "issues": issues, "fixable": p.suffix.lower() == ".md"}

    def open_board(self, path):
        result = self.inspect_file(path)
        if not result["ok"]:
            return {"ok": False, **result}
        app = self._app
        text = app.board_file.open(path)
        app.cfg["file"] = str(Path(path).resolve())
        app.save_cfg()
        app._refresh_tray()
        return {"ok": True, "board": parser.parse(text), "file": app.cfg["file"], "issues": result["issues"]}

    def create_board(self, folder, name):
        name = (name or "").strip() or "todo.md"
        if not name.lower().endswith(".md"):
            name += ".md"
        if any(c in name for c in '\\/:*?"<>|'):
            return {"ok": False, "error": i18n.t("issues.badName")}
        folder_p = Path(folder or "")
        if not folder or not folder_p.is_dir():
            return {"ok": False, "error": i18n.t("issues.folderNotFound")}
        target = folder_p / name
        if target.exists():
            return {"ok": False, "error": i18n.t("issues.exists", name=name)}
        self._app.board_file.write(parser.new_board_text(), target)
        return self.open_board(str(target))

    def fix_file(self, path):
        from kanban.storage import BoardFile
        text = Path(path).read_bytes().decode("utf-8-sig")
        bak = BoardFile.backup(path)
        Path(path).write_text(parser.fix(text), encoding="utf-8", newline="\n")
        res = self.open_board(path)
        res["backup"] = str(bak)
        return res

    def save(self, board):
        try:
            self._app.board_file.write(parser.serialize(board))
            return {"ok": True}
        except Exception as e:  # report to UI instead of failing silently
            return {"ok": False, "error": str(e)}

    def close_board(self):
        app = self._app
        app.board_file.stop()
        app.board_file.path = None
        app.cfg["file"] = None
        app.save_cfg()

    # ------------------------------------------------------------ settings & window
    def set_config(self, key, value):
        if key in ("lanes_on", "collapsed_lanes", "mini_columns", "show_shortcuts",
                   "last_col_done", "mini_stack"):
            self._app.cfg[key] = value
            self._app.save_cfg()
        return self._app.cfg

    def set_theme(self, value):
        self._app.set_theme(value)

    def set_language(self, value):
        self._app.set_language(value)
        return self._app.cfg_payload()

    def set_mini(self, on):
        self._app.set_mini(on)

    def set_on_top(self, on):
        self._app.set_on_top(on)

    def set_autostart(self, on):
        self._app.set_autostart(on)
        return autostart.is_enabled()

    def hide(self):
        self._app.hide()

    def open_in_editor(self):
        self._app.open_in_editor()

    def open_url(self, url):
        """Open a link from a card note in the default browser or mail app."""
        if isinstance(url, str) and url.lower().startswith(("http://", "https://", "mailto:")):
            import webbrowser

            webbrowser.open(url)

    def open_path(self, path):
        if path and Path(path).exists():
            os.startfile(path)  # noqa: S606 - the user's own file

    def style_window(self, theme, title=None):
        self._app.style_window(theme, title)

    def quit(self):
        threading.Thread(target=self._app.quit, daemon=True).start()


def main():
    import webview

    hidden = "--hidden" in sys.argv
    if not single.acquire(config.DIR):
        return  # already running: that copy shows its window instead
    app = App(hidden=hidden)
    single.listen(config.DIR, app.show)
    b = app.cfg["bounds"][app.mode()]
    theme = app.cfg["theme"]
    if theme not in TITLEBAR:
        theme = "light" if autostart.system_uses_light_theme() else "dark"
    window = webview.create_window(
        "kanbanMD",
        UI.as_uri(),  # file:// — no local HTTP server, so no fixed-port clash between instances
        js_api=Api(app),
        width=int(b["width"]), height=int(b["height"]),
        x=b.get("x"), y=b.get("y"),
        min_size=(300, 280),
        on_top=app.cfg["on_top"],
        hidden=hidden,
        background_color={"ascii": "#000000", "dark": "#1f1f1f", "notebook": "#fbfaf3"}.get(theme, "#f5f5f4"),
        text_select=True,
    )
    app.window = window
    window.events.closing += app.on_closing
    window.events.moved += app.on_moved
    window.events.resized += app.on_resized
    window.events.maximized += app.on_maximized
    window.events.restored += app.on_restored
    webview.start(app.on_started, private_mode=False,
                  storage_path=str(config.DIR / "webview"), debug="--debug" in sys.argv)


if __name__ == "__main__":
    main()
