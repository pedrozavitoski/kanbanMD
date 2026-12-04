"""User settings stored in %APPDATA%\\kanbanMD\\config.json."""
from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

from .screen import is_minimized_pos

DIR = Path(os.environ.get("APPDATA", Path.home())) / "kanbanMD"
PATH = DIR / "config.json"
LEGACY_PATH = DIR.with_name("md-kanban") / "config.json"  # settings from before the rename

DEFAULTS = {
    "file": None,
    "theme": "system",        # system | light | dark | ascii
    "language": "system",     # system | pt-BR | en (see kanban/i18n.py)
    "show_shortcuts": True,   # keyboard shortcut bar at the bottom
    "last_col_done": True,    # with no **Complete** column, the last column marks cards done
    "lanes_on": False,
    "collapsed_lanes": [],
    "mini": False,
    "mini_columns": [],       # titles of 1-2 columns shown in mini mode, in the user's order
    "mini_stack": False,      # mini mode: columns stacked (True) or side by side
    "on_top": False,
    "hotkey": "Ctrl+Alt+K",
    "bounds": {
        "full": {"width": 1100, "height": 700, "x": None, "y": None},
        "mini": {"width": 340, "height": 620, "x": None, "y": None},
    },
}


def load() -> dict:
    cfg = json.loads(json.dumps(DEFAULTS))
    src = PATH if PATH.exists() or not LEGACY_PATH.exists() else LEGACY_PATH
    try:
        # utf-8-sig: Notepad and PowerShell may save the file with a BOM
        data = json.loads(src.read_text(encoding="utf-8-sig"))
    except OSError:
        data = {}
    except ValueError:
        # unreadable: keep a copy, since the next save writes the defaults over it
        try:
            shutil.copy2(src, src.with_name(src.stem + ".unreadable.json"))
        except OSError:
            pass
        data = {}
    if not isinstance(data, dict):
        data = {}
    for k, v in data.items():
        if k == "bounds" and isinstance(v, dict):
            for mode in ("full", "mini"):
                cfg["bounds"][mode].update(v.get(mode) or {})
        elif k in cfg:
            cfg[k] = v
    for b in cfg["bounds"].values():
        if is_minimized_pos(b.get("x"), b.get("y")):  # saved while minimized by older versions
            b["x"] = b["y"] = None
    return cfg


def save(cfg: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, PATH)
