-- Migration 001: Enable required extensions
-- PostGIS for geospatial queries, uuid-ossp for UUID generation

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
