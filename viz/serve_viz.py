#!/usr/bin/env python3
"""Serve the repository root over HTTP so /viz/ and /src/ URLs resolve.

Run from anywhere:
  python3 viz/serve_viz.py

Then open:
  http://127.0.0.1:8765/viz/index.html
"""

from __future__ import annotations

import argparse
import http.server
import socketserver
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 8765


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_PORT,
        help=f"TCP port (default {DEFAULT_PORT})",
    )
    parser.add_argument(
        "--bind",
        default="127.0.0.1",
        help="Bind address (default 127.0.0.1)",
    )
    args = parser.parse_args()

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(ROOT), **kwargs)

        def log_message(self, format, *log_args):
            # Quieter default
            if not getattr(self, "path", "").startswith(("/favicon", "/.well-known")):
                super().log_message(format, *log_args)

    with socketserver.TCPServer((args.bind, args.port), Handler) as httpd:
        url = f"http://{args.bind}:{args.port}/viz/index.html"
        print(f"Serving {ROOT}")
        print(f"Open: {url}")
        print("Ctrl+C to stop")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")


if __name__ == "__main__":
    main()
