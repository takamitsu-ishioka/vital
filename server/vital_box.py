"""Sealed boxes between patients' phones and a clinic's PC. See vital_box_serve.sh.

GET /box/<id> reads, PUT writes, DELETE empties the box for good (410 afterwards).
Writing needs the token whose SHA-256 begins with the id. Contents are encrypted
by the pages (web/box.js): this program cannot read them. Nothing is logged.
"""
import hashlib
import os
import re
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 2 * 1024 * 1024
MAX_BOXES = 500          # boxes and "gone" marks together
KEEP_DAYS = 60           # a box nobody writes to
KEEP_GONE_DAYS = 400     # the mark that a box has ended
LOCK = threading.Lock()


def sweep(folder):
    """Remove what is too old. Return how many files are left."""
    now, left = time.time(), 0
    for entry in os.scandir(folder):
        days = KEEP_GONE_DAYS if entry.name.endswith(".gone") else KEEP_DAYS
        if now - entry.stat().st_mtime > days * 86400:
            os.unlink(entry.path)
        else:
            left += 1
    return left


class Handler(BaseHTTPRequestHandler):
    folder = None
    timeout = 30
    server_version, sys_version = "box", ""

    def log_message(self, *args):
        pass

    def answer(self, status, body=b""):
        self.send_response(status)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def box(self, writing):
        """The path without its ending, or None when it was already answered."""
        m = re.fullmatch(r"/box/([0-9a-f]{32})", self.path)
        if not m:
            return self.answer(404)
        if writing:
            token = self.headers.get("X-Box-Token", "")
            if not re.fullmatch(r"[0-9a-f]{32}", token) or hashlib.sha256(bytes.fromhex(token)).hexdigest()[:32] != m[1]:
                self.close_connection = True
                return self.answer(403)
        return os.path.join(self.folder, m[1])

    def do_GET(self):
        path = self.box(False)
        if not path:
            return
        if os.path.exists(path + ".gone"):
            return self.answer(410)
        try:
            with open(path + ".box", "rb") as f:
                body = f.read()
        except FileNotFoundError:
            return self.answer(404)
        self.answer(200, body)

    def do_PUT(self):
        path = self.box(True)
        if not path:
            return
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or not 0 < int(size) <= MAX_BYTES:
            self.close_connection = True
            return self.answer(413)
        body = self.rfile.read(int(size))
        if len(body) != int(size):
            self.close_connection = True
            return self.answer(400)
        with LOCK:
            if os.path.exists(path + ".gone"):
                return self.answer(410)
            if not os.path.exists(path + ".box") and sweep(self.folder) >= MAX_BOXES:
                return self.answer(507)
            fd, new = tempfile.mkstemp(dir=self.folder, suffix=".new")
            with os.fdopen(fd, "wb") as f:
                f.write(body)
            os.replace(new, path + ".box")
        self.answer(204)

    def do_DELETE(self):
        path = self.box(True)
        if not path:
            return
        with LOCK:
            if not os.path.exists(path + ".gone"):
                if not os.path.exists(path + ".box") and sweep(self.folder) >= MAX_BOXES:
                    return self.answer(507)
                open(path + ".gone", "wb").close()
            if os.path.exists(path + ".box"):
                os.unlink(path + ".box")
        self.answer(204)


def serve(handler, folder, port):
    os.makedirs(folder, mode=0o700, exist_ok=True)
    handler.folder = folder
    ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()


if __name__ == "__main__":
    serve(Handler, sys.argv[1], int(sys.argv[2]))
