"""Run the ElectroRoute browser app on loopback using Python's standard library."""
import argparse
import json
import math
import sqlite3
import sys
import threading
import webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
MIME = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".txt": "text/plain; charset=utf-8"}
STUDIES = {"/api/local/kolkata": "kolkata", "/api/local/bengal": "bengal"}
FIELDS = (("latitude", -90, 90), ("longitude", -180, 180),
          ("dailyTraffic", 0, 10000000), ("evPercentage", 0, 100))
MAX_BODY = 8_000_000


def validate(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 5000:
        raise ValueError("Import 1 to 5,000 rows.")
    result = []
    for index, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            raise ValueError(f"Row {index} must be an object.")
        name = row.get("roadName")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 160:
            raise ValueError(f"Invalid roadName in row {index}.")
        values = []
        for field, low, high in FIELDS:
            v = row.get(field)
            if type(v) not in (int, float) or not low <= v <= high or not math.isfinite(v):
                raise ValueError(f"Invalid {field} in row {index}.")
            values.append(v)
        result.append((index, name.strip(), *values))
    return result


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port, database):
        self.database = database
        with closing(sqlite3.connect(database)) as db:
            db.executescript((ROOT / "schema.sql").read_text(encoding="utf-8"))
        super().__init__(("127.0.0.1", port), Handler)


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, status, body, mime):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, value, status=200):
        self.send_bytes(status, json.dumps(value, ensure_ascii=False).encode("utf-8"),
                        "application/json; charset=utf-8")

    def local_host(self):
        port = self.server.server_port
        return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def do_GET(self):
        if not self.local_host():
            return self.send_json({"error": "Local requests only."}, 403)
        path = unquote(urlsplit(self.path).path)
        if path in STUDIES:
            try:
                with closing(sqlite3.connect(self.server.database)) as db:
                    data = db.execute("""SELECT row_number AS id, road_name AS roadName,
                        latitude, longitude, daily_traffic AS dailyTraffic, ev_percentage AS evPercentage
                        FROM traffic WHERE study = ? ORDER BY row_number""", (STUDIES[path],))
                    names = [col[0] for col in data.description]
                    rows = [dict(zip(names, row)) for row in data]
                return self.send_json(rows or None)
            except sqlite3.Error:
                return self.send_json({"error": "Could not read the local database."}, 503)
        try:
            file = (STATIC / (path.lstrip("/") or "index.html")).resolve()
            if STATIC not in file.parents or file.suffix not in MIME or not file.is_file():
                return self.send_error(404)
            self.send_bytes(200, file.read_bytes(), MIME[file.suffix])
        except (OSError, ValueError):
            self.send_error(404)

    def do_PUT(self):
        if not self.local_host() or self.headers.get("Origin") not in {
            None, f"http://{self.headers.get('Host')}"
        }:
            return self.send_json({"error": "Local requests only."}, 403)
        study = STUDIES.get(urlsplit(self.path).path)
        if study is None:
            return self.send_error(404)
        if self.headers.get_content_type() != "application/json":
            return self.send_json({"error": "Expected a JSON request."}, 415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= MAX_BODY:
                return self.send_json({"error": "Invalid upload size."}, 413)
            rows = validate(json.loads(self.rfile.read(size)))
            with closing(sqlite3.connect(self.server.database, timeout=10)) as db, db:
                db.execute("DELETE FROM traffic WHERE study = ?", (study,))
                db.executemany("INSERT INTO traffic VALUES (?, ?, ?, ?, ?, ?, ?)",
                               [(study, *row) for row in rows])
            self.send_json({"saved": len(rows)})
        except (ValueError, RecursionError) as exc:
            self.send_json({"error": str(exc)}, 422)
        except sqlite3.Error:
            self.send_json({"error": "Could not save the local database."}, 503)


def main():
    parser = argparse.ArgumentParser(description="ElectroRoute local web app")
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if args.port is not None and not 0 <= args.port <= 65535:
        parser.error("The port must be between 0 and 65535.")
    db = ROOT / "electroroute.db"
    try:
        server = LocalServer(5000 if args.port is None else args.port, db)
    except OSError as error:
        if args.port is not None or error.errno not in {48, 98, 10048}:
            raise
        server = LocalServer(0, db)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"ElectroRoute is running. Open {url}\nKeep this window open. Press Ctrl+C to stop.", flush=True)
        if not args.no_browser:
            opener = threading.Timer(.3, webbrowser.open, args=(url,))
            opener.daemon = True
            opener.start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    try:
        main()
    except (OSError, sqlite3.Error) as exc:
        sys.exit(f"Could not start ElectroRoute. Extract it to a writable folder. Details: {exc}")
