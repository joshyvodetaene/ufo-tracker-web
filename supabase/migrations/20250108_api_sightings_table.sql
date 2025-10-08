-- API Sightings table for storing data from external APIs
CREATE TABLE IF NOT EXISTS api_sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  -- Unique identifier for deduplication
  data_hash VARCHAR(64) UNIQUE NOT NULL,

  -- Sighting data
  sighting_date TIMESTAMP WITH TIME ZONE NOT NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  location_text TEXT,

  -- Content
  title VARCHAR(255),
  description TEXT NOT NULL,
  category VARCHAR(50) NOT NULL CHECK (category IN ('ufo', 'meteor', 'satellite', 'anomaly', 'report')),

  -- Source information
  source_name VARCHAR(100) NOT NULL,
  source_url TEXT,
  source_type VARCHAR(50) DEFAULT 'api' CHECK (source_type IN ('api', 'crawler', 'manual')),

  -- Additional metadata
  metadata JSONB,

  -- Constraints
  CONSTRAINT valid_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND
    longitude BETWEEN -180 AND 180
  ),
  CONSTRAINT valid_sighting_date CHECK (
    sighting_date <= NOW() + INTERVAL '1 day'
  )
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_api_sightings_date ON api_sightings(sighting_date DESC);
CREATE INDEX IF NOT EXISTS idx_api_sightings_location ON api_sightings USING GIST (
  ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
);
CREATE INDEX IF NOT EXISTS idx_api_sightings_category ON api_sightings(category);
CREATE INDEX IF NOT EXISTS idx_api_sightings_source ON api_sightings(source_name);
CREATE INDEX IF NOT EXISTS idx_api_sightings_created_at ON api_sightings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_sightings_hash ON api_sightings(data_hash);

-- PostGIS extension for geospatial queries
CREATE EXTENSION IF NOT EXISTS postgis;

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_api_sightings_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger for updated_at
CREATE TRIGGER api_sightings_updated_at
  BEFORE UPDATE ON api_sightings
  FOR EACH ROW
  EXECUTE FUNCTION update_api_sightings_updated_at();

-- Row Level Security (RLS)
ALTER TABLE api_sightings ENABLE ROW LEVEL SECURITY;

-- Policy: API sightings are publicly readable
CREATE POLICY "API sightings are publicly readable" ON api_sightings
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Policy: Only service role can write
CREATE POLICY "Only service role can write API sightings" ON api_sightings
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Policy: Only service role can update
CREATE POLICY "Only service role can update API sightings" ON api_sightings
  FOR UPDATE
  TO service_role
  WITH CHECK (true);

-- Policy: Only service role can delete
CREATE POLICY "Only service role can delete API sightings" ON api_sightings
  FOR DELETE
  TO service_role
  USING (true);

-- Create crawler logs table for tracking API poller performance
CREATE TABLE IF NOT EXISTS crawler_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  source_name VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'error', 'partial')),
  items_found INTEGER DEFAULT 0,
  items_added INTEGER DEFAULT 0,
  error_message TEXT,
  execution_time_ms INTEGER DEFAULT 0
);

-- Indexes for crawler logs
CREATE INDEX IF NOT EXISTS idx_crawler_logs_source ON crawler_logs(source_name);
CREATE INDEX IF NOT EXISTS idx_crawler_logs_created_at ON crawler_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crawler_logs_status ON crawler_logs(status);

-- RLS for crawler logs
ALTER TABLE crawler_logs ENABLE ROW LEVEL SECURITY;

-- Policy: Crawler logs are readable by authenticated users
CREATE POLICY "Crawler logs readable by authenticated users" ON crawler_logs
  FOR SELECT
  TO authenticated
  USING (true);

-- Policy: Only service role can write crawler logs
CREATE POLICY "Only service role can write crawler logs" ON crawler_logs
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Create geocode cache table if it doesn't exist
CREATE TABLE IF NOT EXISTS geocode_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  location_text TEXT UNIQUE NOT NULL,
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  provider VARCHAR(50) DEFAULT 'unknown',

  CONSTRAINT valid_geocode_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND
    longitude BETWEEN -180 AND 180
  )
);

-- Indexes for geocode cache
CREATE INDEX IF NOT EXISTS idx_geocode_cache_text ON geocode_cache(location_text);
CREATE INDEX IF NOT EXISTS idx_geocode_cache_provider ON geocode_cache(provider);

-- Trigger for updated_at on geocode cache
CREATE TRIGGER geocode_cache_updated_at
  BEFORE UPDATE ON geocode_cache
  FOR EACH ROW
  EXECUTE FUNCTION update_api_sightings_updated_at();

-- RLS for geocode cache
ALTER TABLE geocode_cache ENABLE ROW LEVEL SECURITY;

-- Policy: Geocode cache is readable by authenticated users
CREATE POLICY "Geocode cache readable by authenticated users" ON geocode_cache
  FOR SELECT
  TO authenticated
  USING (true);

-- Policy: Only service role can write geocode cache
CREATE POLICY "Only service role can write geocode cache" ON geocode_cache
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Create a view for recent API sightings with human-readable formatting
CREATE OR REPLACE VIEW recent_api_sightings AS
SELECT
  id,
  sighting_date,
  latitude,
  longitude,
  location_text,
  title,
  LEFT(description, 200) as description_preview,
  category,
  source_name,
  source_url,
  created_at,
  metadata
FROM api_sightings
WHERE created_at > NOW() - INTERVAL '7 days'
ORDER BY sighting_date DESC;

-- Grant access to the view
GRANT SELECT ON recent_api_sightings TO anon, authenticated;