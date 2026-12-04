"""System tray icon (pystray)."""
from __future__ import annotations

import pystray
from PIL import Image

from . import autostart, i18n
from .icon import draw_mark


def make_icon(light_taskbar: bool) -> Image.Image:
    fg = (32, 32, 32, 255) if light_taskbar else (240, 240, 240, 255)
    return draw_mark(64, fg)


class Tray:
    def __init__(self, app):
        self.app = app  # the App instance from app.py
        # Labels are callables so a language change shows up on the next update_menu().
        tr = lambda key: (lambda _: i18n.t(key))  # noqa: E731
        theme = lambda value: pystray.MenuItem(  # noqa: E731
            tr("tray.theme" + value.capitalize()),
            lambda: app.set_theme(value),
            checked=lambda _: app.cfg["theme"] == value,
            radio=True,
        )
        lang_names = {"system": tr("tray.languageSystem"), "pt-BR": "Português", "en": "English"}
        language = lambda value: pystray.MenuItem(  # noqa: E731
            lang_names[value],
            lambda: app.set_language(value),
            checked=lambda _: (app.cfg.get("language") or "system") == value,
            radio=True,
        )
        menu = pystray.Menu(
            pystray.MenuItem(tr("tray.showHide"), lambda: app.toggle_visible(), default=True),
            pystray.MenuItem(tr("tray.mini"), lambda: app.set_mini(not app.cfg["mini"]),
                             checked=lambda _: app.cfg["mini"]),
            pystray.MenuItem(tr("tray.onTop"), lambda: app.set_on_top(not app.cfg["on_top"]),
                             checked=lambda _: app.cfg["on_top"]),
            pystray.MenuItem(tr("tray.theme"), pystray.Menu(theme("system"), theme("light"), theme("dark"),
                                                       theme("ascii"),
                                                       theme("notebook"))),
            pystray.MenuItem(tr("tray.language"), pystray.Menu(language("system"), language("pt-BR"),
                                                          language("en"))),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem(tr("tray.pickFile"), lambda: app.show_start()),
            pystray.MenuItem(tr("tray.openInEditor"), lambda: app.open_in_editor(),
                             enabled=lambda _: bool(app.cfg.get("file"))),
            pystray.MenuItem(tr("tray.autostart"), lambda: app.set_autostart(not autostart.is_enabled()),
                             checked=lambda _: autostart.is_enabled()),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem(tr("tray.quit"), lambda: app.quit()),
        )
        self.icon = pystray.Icon("kanbanMD", make_icon(autostart.system_uses_light_theme()),
                                 "kanbanMD", menu)

    def start(self):
        self.icon.run_detached()

    def refresh(self):
        self.icon.update_menu()

    def stop(self):
        self.icon.stop()
