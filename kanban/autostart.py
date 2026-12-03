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


def registered_command() -> str | None:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as k:
            return winreg.QueryValueEx(k, NAME)[0]
    except OSError:
        return None


def exe_of(cmd: str) -> str:
    """The program path at the start of a Run command ("C:\\x\\a.exe" --hidden -> C:\\x\\a.exe)."""
    cmd = cmd.strip()
    if cmd.startswith('"'):
        return cmd[1:].split('"', 1)[0]
    return cmd.split(" ", 1)[0]


def repair() -> bool:
    """Point the Run entry at this exe when the one it names is gone (the folder was moved).

    Only for the packaged app, and only when the registered exe no longer
    exists, so a second copy (a test build, another download) never takes
    over the entry of the copy the user actually installed.
    """
    if not getattr(sys, "frozen", False):
        return False
    cmd = registered_command()
    if not cmd or cmd == command() or Path(exe_of(cmd)).exists():
        return False
    set_enabled(True)
    return True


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
