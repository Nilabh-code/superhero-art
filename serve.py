#!/usr/bin/env python3
"""Static file server with HTTP Range support (needed for <audio> seeking/playback).

Usage: python3 serve.py [port]
Serves the directory this file lives in.
"""
import http.server
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8091


class RangeHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        range_header = self.headers.get("Range")
        path = self.translate_path(self.path)
        if range_header and os.path.isfile(path):
            m = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
            if m and (m.group(1) or m.group(2)):
                fsize = os.path.getsize(path)
                start = int(m.group(1)) if m.group(1) else 0
                end = min(int(m.group(2)) if m.group(2) else fsize - 1, fsize - 1)
                if start >= fsize:
                    self.send_error(416, "Range Not Satisfiable")
                    return
                length = end - start + 1
                ctype = self.guess_type(path)
                try:
                    with open(path, "rb") as f:
                        f.seek(start)
                        self.send_response(206)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Content-Range", f"bytes {start}-{end}/{fsize}")
                        self.send_header("Accept-Ranges", "bytes")
                        self.send_header("Content-Length", str(length))
                        self.end_headers()
                        remaining = length
                        while remaining > 0:
                            chunk = f.read(min(65536, remaining))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                except (IOError, OSError):
                    self.send_error(404, "File not found")
                return
        return super().do_GET()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # Cache policy: code/HTML must always be fresh (the site is under active
    # development and stale modules once hid a whole scene update); vendored
    # libs, models and audio are stable — cache them for a week. If a stable
    # asset ever changes, rename it or bump a query string.
    def end_headers(self):
        path = self.path.split("?")[0]
        if path.startswith(("/lib/", "/models/", "/music/")):
            self.send_header("Cache-Control", "public, max-age=604800")
        else:
            self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), RangeHandler) as httpd:
        print(f"serving {ROOT} on http://127.0.0.1:{PORT}")
        httpd.serve_forever()