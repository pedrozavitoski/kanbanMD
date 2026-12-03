"""The kanbanMD mark: a markdown checkbox "[ ]" holding three kanban columns, "[|||]".

Single source for the tray icon and the .exe icon (tools/make_icons.py).
Geometry lives on a 64x64 grid and mirrors assets/kanbanMD.svg.
"""
from __future__ import annotations

from PIL import Image, ImageDraw

Color = tuple[int, int, int, int]

# 64-grid shapes: (x0, y0, x1, y1). Brackets are 6 units thick; bars top-aligned, decreasing height.
_BRACKETS = [
    (7, 9, 13, 55), (7, 9, 21, 15), (7, 49, 21, 55),      # [
    (51, 9, 57, 55), (43, 9, 57, 15), (43, 49, 57, 55),   # ]
]
_BARS = [(19, 19, 25, 49), (29, 19, 35, 40), (39, 19, 45, 31)]

# Hand-placed pixels for 16 px, where the scaled shape would blur into a blob.
_BRACKETS_16 = [(1, 1, 2, 14), (1, 1, 3, 2), (1, 13, 3, 14),
                (13, 1, 14, 14), (12, 1, 14, 2), (12, 13, 14, 14)]
_BARS_16 = [(4, 4, 5, 12), (7, 4, 8, 9), (10, 4, 11, 6)]


def _mark_16(fg: Color, bg: Color | None) -> Image.Image:
    img = Image.new("RGBA", (16, 16), bg or (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for box in _BRACKETS_16 + _BARS_16:
        d.rectangle(box, fill=fg)
    return img


def draw_mark(size: int, fg: Color, bg: Color | None = None) -> Image.Image:
    """Return the mark as a size x size RGBA image.

    With ``bg`` the mark sits on a tile (rounded from 32 px up); without it the
    background is transparent and the mark fills the canvas.
    """
    if size <= 16:
        img = _mark_16(fg, bg)
        return img if size == 16 else img.resize((size, size), Image.LANCZOS)

    ss = 4  # supersample, then downscale for clean anti-aliasing
    big = size * ss
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg is not None:
        radius = big * 0.22 if size >= 32 else 0
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=radius, fill=bg)
        area, offset = big * 0.7, big * 0.15
    else:
        area, offset = big, 0
    k = area / 64
    for x0, y0, x1, y1 in _BRACKETS:
        d.rectangle((offset + x0 * k, offset + y0 * k, offset + x1 * k - 1, offset + y1 * k - 1), fill=fg)
    for x0, y0, x1, y1 in _BARS:
        d.rounded_rectangle((offset + x0 * k, offset + y0 * k, offset + x1 * k - 1, offset + y1 * k - 1),
                            radius=1.5 * k, fill=fg)
    return img.resize((size, size), Image.LANCZOS)
