"""Global hotkey through Win32 RegisterHotKey, on its own message-loop thread."""
from __future__ import annotations

import ctypes
import threading
from ctypes import wintypes

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

MODS = {"ALT": 0x1, "CTRL": 0x2, "CONTROL": 0x2, "SHIFT": 0x4, "WIN": 0x8}
MOD_NOREPEAT = 0x4000
WM_HOTKEY = 0x0312
WM_QUIT = 0x0012


def parse(combo: str) -> tuple[int, int]:
    mods, vk = 0, None
    for part in combo.replace(" ", "").split("+"):
        p = part.upper()
        if p in MODS:
            mods |= MODS[p]
        elif len(p) == 1 and p.isalnum():
            vk = ord(p)
        elif p.startswith("F") and p[1:].isdigit():
            vk = 0x6F + int(p[1:])
        elif p == "SPACE":
            vk = 0x20
    if vk is None:
        raise ValueError(f"Atalho inválido: {combo}")
    return mods | MOD_NOREPEAT, vk


class GlobalHotkey:
    def __init__(self, combo: str, callback):
        self.combo = combo
        self.callback = callback
        self.ok = False
        self._thread_id = None
        self._ready = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def start(self) -> bool:
        self._thread.start()
        self._ready.wait(2)
        return self.ok

    def _run(self):
        self._thread_id = kernel32.GetCurrentThreadId()
        mods, vk = parse(self.combo)
        self.ok = bool(user32.RegisterHotKey(None, 1, mods, vk))
        self._ready.set()
        if not self.ok:
            return
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            if msg.message == WM_HOTKEY:
                try:
                    self.callback()
                except Exception:  # never kill the loop
                    pass
        user32.UnregisterHotKey(None, 1)

    def stop(self):
        if self._thread_id:
            user32.PostThreadMessageW(self._thread_id, WM_QUIT, 0, 0)
