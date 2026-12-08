CREATE TABLE IF NOT EXISTS traffic (
    study TEXT NOT NULL CHECK (study IN ('kolkata', 'bengal')),
    row_number INTEGER NOT NULL CHECK (row_number >= 1),
    road_name TEXT NOT NULL CHECK (length(road_name) BETWEEN 1 AND 160),
    latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    daily_traffic REAL NOT NULL CHECK (daily_traffic BETWEEN 0 AND 10000000),
    ev_percentage REAL NOT NULL CHECK (ev_percentage BETWEEN 0 AND 100),
    PRIMARY KEY (study, row_number)
);
