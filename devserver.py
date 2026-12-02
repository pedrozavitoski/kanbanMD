"""Dev-only: serve ui/ in a regular browser with the real Python API over HTTP.

Usage: .venv\Scripts\python devserver.py [port]   then open http://localhost:8765/?dev=1
Uses a separate config dir so it never touches the real app's settings.
"""
import json
import os
import sys
import tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ["APPDATA"] = os.environ.get("MDK_DEV_APPDATA") or tempfile.mkdtemp(prefix="mdk-dev-")

from app import Api, App  # noqa: E402

ROOT = Path(__file__).resolve().parent / "ui"
api = Api(App())
api.set_autostart = lambda on: False  # never touch the registry from dev mode


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def do_POST(self):
        name = self.path.removeprefix("/api/")
        args = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or "[]")
        try:
            if name.startswith("_") or not hasattr(api, name):
                raise AttributeError(name)
            result = getattr(api, name)(*args)
        except Exception as e:  # surface errors to the page
            result = {"__error": f"{type(e).__name__}: {e}"}
        body = json.dumps(result, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"md-kanban dev: http://localhost:{port}/?dev=1  (config em {os.environ['APPDATA']})", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
