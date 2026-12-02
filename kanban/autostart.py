"""Start with Windows via HKCU\\...\\Run (no admin needed)."""
from __future__ import annotations

import sys
import winreg
from pathlib import Path

KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
NAME = "kanbanMD"
LEGACY_NAME = "md-kanban"  # Run value written before the rename


def command() -> str:
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}" --hidden'
    exe = Path(sys.executable)
    pyw = exe.with_name("pythonw.exe")
    script = Path(__file__).resolve().parents[1] / "app.py"
    return f'"{pyw if pyw.exists() else exe}" "{script}" --hidden'


def migrate_legacy() -> None:
    """Replace the old "md-kanban" Run entry, if any, with one pointing at this app."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY, 0, winreg.KEY_ALL_ACCESS) as k:
            winreg.QueryValueEx(k, LEGACY_NAME)
            winreg.DeleteValue(k, LEGACY_NAME)
            winreg.SetValueEx(k, NAME, 0, winreg.REG_SZ, command())
    except OSError:
        pass


def is_enabled() -> bool:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as k:
            winreg.QueryValueEx(k, NAME)
            return True
    except OSError:
        return False


def set_enabled(on: bool) -> None:
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, NAME, 0, winreg.REG_SZ, command())
        else:
            try:
                winreg.DeleteValue(k, NAME)
            except OSError:
                pass


def system_uses_light_theme() -> bool:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as k:
            return bool(winreg.QueryValueEx(k, "SystemUsesLightTheme")[0])
    except OSError:
        return False
