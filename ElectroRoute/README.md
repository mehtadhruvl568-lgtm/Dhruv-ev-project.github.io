# ElectroRoute working prototype

A local edition of the ElectroRoute web app. It reuses the supplied React/Leaflet dashboard and its West Bengal example, with the 25-site Kolkata study, named locality search, OpenStreetMap streets and on-device analysis.

## Start

Extract the entire directory to a writable folder. On Windows, double-click `start.bat`. On macOS or Linux, run `python3 app.py`. Use Python 3.10 or newer. The standard-library server opens a browser, binds to 127.0.0.1 and tries port 5000. It chooses an available port if another application uses the default. The printed address is the one to open. The local edition requires no account.

Use `python app.py --port 5050 --no-browser` to select a port and open the browser yourself. Close the terminal or press Ctrl+C to stop the service. The hosting service and the local PC store data separately.

## Try the app

1. Select **Kolkata · 25 ranked sites**. Search for **Salt Lake**, choose a site and use **Split** to see its score, estimated energy demand and 500 m demand analysis.
2. Toggle **Traffic** to see the traffic markers. **Map** expands the street map. The **Analytics** view summarizes the selected planning scenario.
3. Select **West Bengal · reference demo** to explore the locations in the uploaded ElectroRoute reference.
4. Click **Export** to save the current traffic records. Use **Import** to load the included sample CSV, a compatible CSV, or a JSON array. Imports replace the traffic layer for the selected study. Reimport the original export to restore those records.
5. For a disconnected demonstration, open **Offline map** or double-click `static/offline.html`. This snapshot always shows the original Kolkata study.

## Data and calculations

The map uses OpenStreetMap cartography with attribution. The demonstration's traffic counts, planning sites, cost estimates and returns are simulated. A planning pin identifies a candidate site. No operational charger or live availability is verified there.

The Kolkata rankings are the saved output of the earlier planning model. The supplied web demand calculation uses a 500 m radius, 100 m grid spacing and a Gaussian kernel with a 180 m bandwidth. Changing traffic records updates that density analysis. Overall site rankings stay tied to the original study. Energy estimates for the 25 Kolkata sites assume 15 kWh per modeled session. The copilot uses on-device rules.

The Python server creates `electroroute.db` on first start. Each study can have its own imported traffic dataset. SQLite saves complete replacements in a single transaction. Multiple tabs see saved changes after refresh. Copy the database with the app closed to back up imports.

## Import format

Supported CSV columns are `roadName,latitude,longitude,dailyTraffic,evPercentage`. A JSON array accepts the same keys. EV percentage is a number between 0 and 100. Imports support up to 5,000 rows and a 3 MB input file. Use the included example for an import test.

## Files

| File | Purpose |
|---|---|
| app.py | Local HTTP service, validation, SQLite persistence and browser launcher |
| start.bat | Windows launcher |
| schema.sql | Table constraints and per-study record keys |
| static/index.html | Full app entry point, served by app.py |
| static/assets/app.js, ui.css | Adapted frontend build from ElectroRoute |
| static/assets/workspace.js | Import/export, locality search, map interaction and planning explanations |
| static/assets/demand.js, study.js | Spatial kernel analysis and bundled study data |
| static/offline.html | Standalone Kolkata coordinate map |
| sample_traffic_data.csv | Three synthetic traffic observations |
| test_app.py, TEST_RESULTS.txt | Repeatable local tests and recorded results |

Run `python -m unittest -v test_app` from this folder. The tests use a disposable database.
