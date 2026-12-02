"""File I/O for the board: atomic writes, line-ending preservation, change watching."""
from __future__ import annotations

import hashlib
import os
import shutil
import threading
import time
from pathlib import Path

from watchdog.events import FileSystemEventHandler
from watchdog.observers import Observer


def _hash(text: str) -> str:
    return hashlib.sha1(text.replace("\r\n", "\n").encode("utf-8")).hexdigest()


class BoardFile:
    def __init__(self, on_external_change):
        self.path: Path | None = None
        self.newline = "\n"
        self._last_hash: str | None = None
        self._on_change = on_external_change
        self._observer: Observer | None = None
        self._timer: threading.Timer | None = None
        self._lock = threading.Lock()

    # ------------------------------------------------------------ read/write
    def read(self, path: str | Path) -> str:
        raw = Path(path).read_bytes()
        text = raw.decode("utf-8-sig")  # raises UnicodeDecodeError for non-UTF-8 files
        return text

    def open(self, path: str | Path) -> str:
        text = self.read(path)
        self.path = Path(path)
        self.newline = "\r\n" if "\r\n" in text else "\n"
        self._last_hash = _hash(text)
        self._watch()
        return text

    def write(self, text: str, path: str | Path | None = None) -> None:
        target = Path(path or self.path)
        data = text.replace("\r\n", "\n")
        if self.newline == "\r\n" and target == self.path:
            data = data.replace("\n", "\r\n")
        with self._lock:
            self._last_hash = _hash(data) if target == self.path else self._last_hash
            tmp = target.with_name(f".{target.name}.tmp")
            with open(tmp, "w", encoding="utf-8", newline="") as f:
                f.write(data)
            for attempt in range(10):  # another editor may hold the file briefly
                try:
                    os.replace(tmp, target)
                    break
                except PermissionError:
                    if attempt == 9:
                        raise
                    time.sleep(0.1)

    @staticmethod
    def backup(path: str | Path) -> Path:
        p = Path(path)
        bak = p.with_suffix(p.suffix + ".bak")
        shutil.copy2(p, bak)
        return bak

    # ------------------------------------------------------------ watching
    def _watch(self):
        self.stop()
        handler = _Handler(self)
        self._observer = Observer()
        self._observer.schedule(handler, str(self.path.parent), recursive=False)
        self._observer.daemon = True
        self._observer.start()

    def _touched(self, src: str):
        if self.path is None or Path(src).resolve() != self.path.resolve():
            return
        if self._timer:
            self._timer.cancel()
        self._timer = threading.Timer(0.25, self._check)
        self._timer.daemon = True
        self._timer.start()

    def _check(self):
        if self.path is None:
            return
        if not self.path.exists():
            self._on_change(None)
            return
        try:
            text = self.read(self.path)
        except (OSError, UnicodeDecodeError):
            return
        with self._lock:
            h = _hash(text)
            if h == self._last_hash:
                return
            self._last_hash = h
        self._on_change(text)

    def stop(self):
        if self._observer:
            self._observer.stop()
            self._observer = None


class _Handler(FileSystemEventHandler):
    def __init__(self, bf: BoardFile):
        self.bf = bf

    def on_any_event(self, event):
        if event.is_directory:
            return
        for attr in ("src_path", "dest_path"):
            p = getattr(event, attr, None)
            if p:
                self.bf._touched(os.fsdecode(p))
