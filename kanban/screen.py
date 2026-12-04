"""Keep the window on a monitor.

Windows reports a minimized window at (-32000, -32000); saving that as the
window position puts the window far off screen on the next start. A saved
position can also point at a monitor that was unplugged since.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt

MINIMIZED_LIMIT = -30000  # Windows parks minimized windows at -32000


def is_minimized_pos(x, y) -> bool:
    return any(isinstance(v, (int, float)) and v <= MINIMIZED_LIMIT for v in (x, y))


def place_inside(rect, work):
    """Top-left (x, y) that centers rect (l, t, r, b) inside the work area (l, t, r, b).

    A window larger than the work area is pinned to its top-left corner.
    """
    w, h = rect[2] - rect[0], rect[3] - rect[1]
    ww, wh = work[2] - work[0], work[3] - work[1]
    return work[0] + max(0, (ww - w) // 2), work[1] + max(0, (wh - h) // 2)


class _MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", wt.DWORD), ("rcMonitor", wt.RECT), ("rcWork", wt.RECT), ("dwFlags", wt.DWORD)]


def ensure_visible(hwnd: int) -> bool:
    """Move the window to the middle of the primary monitor if it is on no monitor.

    Returns True when it had to be moved.
    """
    user32 = ctypes.windll.user32
    user32.MonitorFromRect.restype = wt.HMONITOR
    user32.MonitorFromRect.argtypes = [ctypes.POINTER(wt.RECT), wt.DWORD]
    user32.MonitorFromPoint.restype = wt.HMONITOR
    user32.MonitorFromPoint.argtypes = [wt.POINT, wt.DWORD]
    r = wt.RECT()
    if not user32.GetWindowRect(wt.HWND(hwnd), ctypes.byref(r)):
        return False
    if user32.IsIconic(wt.HWND(hwnd)) or user32.MonitorFromRect(ctypes.byref(r), 0):  # 0 = MONITOR_DEFAULTTONULL
        return False
    mon = user32.MonitorFromPoint(wt.POINT(0, 0), 1)  # 1 = MONITOR_DEFAULTTOPRIMARY
    info = _MONITORINFO()
    info.cbSize = ctypes.sizeof(_MONITORINFO)
    if not user32.GetMonitorInfoW(mon, ctypes.byref(info)):
        return False
    w = info.rcWork
    x, y = place_inside((r.left, r.top, r.right, r.bottom), (w.left, w.top, w.right, w.bottom))
    # SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS: never blocks on the UI thread
    user32.SetWindowPos(wt.HWND(hwnd), None, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010 | 0x4000)
    return True
