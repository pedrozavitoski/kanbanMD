"""Generate assets/kanbanMD.ico and assets/kanbanMD.png from kanban/icon.py.

Run from the project root: python tools/make_icons.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from kanban.icon import draw_mark  # noqa: E402

BLACK = (17, 17, 17, 255)
WHITE = (255, 255, 255, 255)
SIZES = (16, 24, 32, 48, 64, 128, 256)


def main() -> None:
    out = ROOT / "assets"
    out.mkdir(exist_ok=True)
    frames = [draw_mark(s, BLACK, WHITE) for s in SIZES]
    frames[-1].save(out / "kanbanMD.ico", format="ICO", sizes=[(s, s) for s in SIZES],
                    append_images=frames[:-1])
    draw_mark(512, BLACK, WHITE).save(out / "kanbanMD.png")
    print(f"ok: {out / 'kanbanMD.ico'}, {out / 'kanbanMD.png'}")


if __name__ == "__main__":
    main()
