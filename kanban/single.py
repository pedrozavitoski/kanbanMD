"""One running copy per settings folder.

Opening kanbanMD again (Start menu, a shortcut, the .exe) used to start another
copy, each with its own tray icon, all writing the same config.json. Now the
first copy owns a named mutex; a later one signals it to show its window and
exits. The names include a hash of the settings folder, so copies started with
a different APPDATA (tests, screenshots) stay independent.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import hashlib
import threading

ERROR_ALREADY_EXISTS = 183
INFINITE = 0xFFFFFFFF
EVENT_MODIFY_STATE = 0x0002

_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_k32.CreateMutexW.restype = wt.HANDLE
_k32.CreateMutexW.argtypes = [wt.LPVOID, wt.BOOL, wt.LPCWSTR]
_k32.CreateEventW.restype = wt.HANDLE
_k32.CreateEventW.argtypes = [wt.LPVOID, wt.BOOL, wt.BOOL, wt.LPCWSTR]
_k32.OpenEventW.restype = wt.HANDLE
_k32.OpenEventW.argtypes = [wt.DWORD, wt.BOOL, wt.LPCWSTR]
_k32.SetEvent.argtypes = [wt.HANDLE]
_k32.WaitForSingleObject.argtypes = [wt.HANDLE, wt.DWORD]
_k32.CloseHandle.argtypes = [wt.HANDLE]

_held = []  # keep the handles alive for the life of the process


def names(settings_dir) -> tuple[str, str]:
    key = hashlib.sha1(str(settings_dir).lower().encode("utf-8")).hexdigest()[:12]
    return f"Local\\kanbanMD-{key}", f"Local\\kanbanMD-show-{key}"


def acquire(settings_dir) -> bool:
    """True if this is the first copy. Otherwise asks the first copy to show itself."""
    mutex_name, event_name = names(settings_dir)
    mutex = _k32.CreateMutexW(None, False, mutex_name)
    if mutex and ctypes.get_last_error() == ERROR_ALREADY_EXISTS:
        _k32.CloseHandle(mutex)
        ev = _k32.OpenEventW(EVENT_MODIFY_STATE, False, event_name)
        if ev:
            _k32.SetEvent(ev)
            _k32.CloseHandle(ev)
        return False
    if mutex:
        _held.append(mutex)
    return True


def listen(settings_dir, on_show) -> None:
    """Call on_show (from a background thread) whenever another copy is opened."""
    ev = _k32.CreateEventW(None, False, False, names(settings_dir)[1])  # auto-reset
    if not ev:
        return
    _held.append(ev)

    def loop():
        while _k32.WaitForSingleObject(ev, INFINITE) == 0:
            try:
                on_show()
            except Exception:  # noqa: BLE001 - never let the listener die
                pass

    threading.Thread(target=loop, name="single-instance", daemon=True).start()
