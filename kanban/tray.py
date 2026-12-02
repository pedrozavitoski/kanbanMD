"""System tray icon (pystray)."""
from __future__ import annotations

import pystray
from PIL import Image, ImageDraw

from . import autostart


def make_icon(light_taskbar: bool) -> Image.Image:
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    fg = (40, 40, 40, 255) if light_taskbar else (235, 235, 235, 255)
    accent = (55, 138, 221, 255)
    d.rounded_rectangle((2, 2, 62, 62), radius=12, outline=fg, width=4)
    for i, h in enumerate((38, 24, 14)):
        x = 11 + i * 15
        d.rounded_rectangle((x, 12, x + 11, 12 + h), radius=3, fill=accent if i == 0 else fg)
    return img


class Tray:
    def __init__(self, app):
        self.app = app  # the App instance from app.py
        theme = lambda value: pystray.MenuItem(  # noqa: E731
            {"system": "Seguir o sistema", "light": "Claro", "dark": "Escuro",
             "ascii": "ASCII (monitor antigo)"}[value],
            lambda: app.set_theme(value),
            checked=lambda _: app.cfg["theme"] == value,
            radio=True,
        )
        menu = pystray.Menu(
            pystray.MenuItem("Mostrar / esconder", lambda: app.toggle_visible(), default=True),
            pystray.MenuItem("Modo mini", lambda: app.set_mini(not app.cfg["mini"]),
                             checked=lambda _: app.cfg["mini"]),
            pystray.MenuItem("Sempre no topo", lambda: app.set_on_top(not app.cfg["on_top"]),
                             checked=lambda _: app.cfg["on_top"]),
            pystray.MenuItem("Tema", pystray.Menu(theme("system"), theme("light"), theme("dark"),
                                             theme("ascii"))),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Escolher arquivo…", lambda: app.show_start()),
            pystray.MenuItem("Abrir .md no editor", lambda: app.open_in_editor(),
                             enabled=lambda _: bool(app.cfg.get("file"))),
            pystray.MenuItem("Iniciar com o Windows", lambda: app.set_autostart(not autostart.is_enabled()),
                             checked=lambda _: autostart.is_enabled()),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Sair", lambda: app.quit()),
        )
        self.icon = pystray.Icon("md-kanban", make_icon(autostart.system_uses_light_theme()),
                                 "md-kanban", menu)

    def start(self):
        self.icon.run_detached()

    def refresh(self):
        self.icon.update_menu()

    def stop(self):
        self.icon.stop()
