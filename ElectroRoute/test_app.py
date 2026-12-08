import json
from pathlib import Path
import re
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from app import LocalServer


class AppTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name) / "planner.db"
        self.start()
        self.addCleanup(self.stop)
        self.row = {"roadName": "Salt Lake demo", "latitude": 22.58825, "longitude": 88.4129,
                    "dailyTraffic": 4800, "evPercentage": 6}

    def start(self):
        self.server = LocalServer(0, self.db)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, path, rows=None, origin=None):
        headers = {"Content-Type": "application/json"}
        if origin:
            headers["Origin"] = origin
        req = Request(self.url + path, data=None if rows is None else json.dumps(rows).encode(),
                      method="GET" if rows is None else "PUT", headers=headers)
        with urlopen(req, timeout=5) as r:
            return r.read()

    def test_dashboard_assets_and_offline(self):
        home = self.request("/").decode()
        self.assertIn("ElectroRoute", home)
        for asset in re.findall(r'(?:src|href)="(assets/[^"]+)"', home):
            self.assertGreater(len(self.request("/" + asset)), 0)
        self.assertIn(b"Salt Lake", self.request("/offline.html"))
        self.assertIn(b"tile.openstreetmap.org", self.request("/assets/app.js"))

    def test_import_persists_across_restart(self):
        self.assertIsNone(json.loads(self.request("/api/local/kolkata")))
        self.request("/api/local/kolkata", [self.row])
        self.stop()
        self.start()
        self.assertEqual(json.loads(self.request("/api/local/kolkata")), [dict(self.row, id=1)])
        self.assertIsNone(json.loads(self.request("/api/local/bengal")))

    def test_invalid_update_retains_previous_dataset(self):
        path = "/api/local/kolkata"
        self.request(path, [self.row])
        with self.assertRaises(HTTPError) as error:
            self.request(path, [self.row, dict(self.row, latitude=300)])
        self.assertEqual(error.exception.code, 422)
        self.assertEqual(len(json.loads(self.request(path))), 1)
        self.request(path, [dict(self.row, roadName="New Town")])
        self.assertEqual(json.loads(self.request(path))[0]["roadName"], "New Town")

    def test_cross_origin_and_private_files(self):
        with self.assertRaises(HTTPError) as error:
            self.request("/api/local/kolkata", [self.row], origin="https://example.invalid")
        self.assertEqual(error.exception.code, 403)
        for path in ("/app.py", "/electroroute.db", "/../schema.sql"):
            with self.assertRaises(HTTPError) as error:
                self.request(path)
            self.assertEqual(error.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
