-- Migration for Webcrawler and API Integration features

-- ============================================================================
-- CRAWL JOBS TRACKING
-- ============================================================================

CREATE TABLE crawl_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL CHECK (source IN ('nuforc', 'reddit', 'twitter', 'news', 'enigma', 'mufon')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed', 'cancelled')),
  items_found INTEGER DEFAULT 0,
  items_processed INTEGER DEFAULT 0,
  items_inserted INTEGER DEFAULT 0,
  items_skipped INTEGER DEFAULT 0,
  errors JSONB DEFAULT '[]'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  
  CONSTRAINT valid_counts CHECK (
    items_processed = items_inserted + items_skipped
  )
);

CREATE INDEX idx_crawl_jobs_source ON crawl_jobs(source);
CREATE INDEX idx_crawl_jobs_status ON crawl_jobs(status);
CREATE INDEX idx_crawl_jobs_started_at ON crawl_jobs(started_at DESC);

-- ============================================================================
-- RAW SCRAPED DATA
-- ============================================================================

CREATE TABLE raw_sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  source_url TEXT,
  source_id TEXT, -- External ID from source (e.g., Reddit post ID)
  raw_data JSONB NOT NULL,
  scraped_at TIMESTAMPTZ DEFAULT NOW(),
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  sighting_id UUID REFERENCES sightings(id) ON DELETE SET NULL,
  processing_error TEXT,
  
  -- Prevent duplicate scrapes from same source
  UNIQUE(source, source_id)
);

CREATE INDEX idx_raw_sightings_source ON raw_sightings(source);
CREATE INDEX idx_raw_sightings_processed ON raw_sightings(processed) WHERE processed = FALSE;
CREATE INDEX idx_raw_sightings_scraped_at ON raw_sightings(scraped_at DESC);
CREATE INDEX idx_raw_sightings_source_id ON raw_sightings(source, source_id);

-- ============================================================================
-- API POLL HISTORY
-- ============================================================================

CREATE TABLE api_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  api_name TEXT NOT NULL CHECK (api_name IN (
    'nasa_fireball', 'space_track', 'celestrak', 'opensky', 
    'news_api', 'reddit_api', 'twitter_api'
  )),
  polled_at TIMESTAMPTZ DEFAULT NOW(),
  success BOOLEAN DEFAULT TRUE,
  items_fetched INTEGER DEFAULT 0,
  response_time_ms INTEGER,
  error_message TEXT,
  next_poll_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX idx_api_polls_api_name ON api_polls(api_name);
CREATE INDEX idx_api_polls_polled_at ON api_polls(polled_at DESC);
CREATE INDEX idx_api_polls_success ON api_polls(success);

-- ============================================================================
-- DUPLICATE DETECTION
-- ============================================================================

CREATE TABLE duplicate_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_id UUID REFERENCES sightings(id) ON DELETE CASCADE,
  potential_duplicate_id UUID REFERENCES sightings(id) ON DELETE CASCADE,
  similarity_score DECIMAL(3,2) CHECK (similarity_score >= 0 AND similarity_score <= 1),
  matched_fields TEXT[], -- ['location', 'datetime', 'description']
  match_type TEXT CHECK (match_type IN ('exact', 'near_exact', 'similar', 'possible')),
  checked_at TIMESTAMPTZ DEFAULT NOW(),
  reviewed BOOLEAN DEFAULT FALSE,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  is_duplicate BOOLEAN,
  
  CONSTRAINT different_sightings CHECK (sighting_id != potential_duplicate_id)
);

CREATE INDEX idx_duplicate_checks_sighting_id ON duplicate_checks(sighting_id);
CREATE INDEX idx_duplicate_checks_similarity ON duplicate_checks(similarity_score DESC);
CREATE INDEX idx_duplicate_checks_reviewed ON duplicate_checks(reviewed) WHERE reviewed = FALSE;

-- ============================================================================
-- GEOCODING CACHE
-- ============================================================================

CREATE TABLE geocoding_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  address TEXT NOT NULL,
  location GEOGRAPHY(POINT, 4326),
  formatted_address TEXT,
  geocoded_at TIMESTAMPTZ DEFAULT NOW(),
  service TEXT DEFAULT 'google', -- google, nominatim, mapbox
  confidence DECIMAL(3,2), -- 0.00 to 1.00
  metadata JSONB,
  
  UNIQUE(address, service)
);

CREATE INDEX idx_geocoding_cache_address ON geocoding_cache(address);
CREATE INDEX idx_geocoding_cache_location ON geocoding_cache USING GIST(location);

-- ============================================================================
-- SOURCE RELIABILITY TRACKING
-- ============================================================================

CREATE TABLE source_reliability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL UNIQUE,
  total_items INTEGER DEFAULT 0,
  processed_items INTEGER DEFAULT 0,
  verified_items INTEGER DEFAULT 0,
  duplicate_items INTEGER DEFAULT 0,
  spam_items INTEGER DEFAULT 0,
  reliability_score DECIMAL(3,2) DEFAULT 0.50, -- 0.00 to 1.00
  last_updated TIMESTAMPTZ DEFAULT NOW(),
  
  CHECK (processed_items <= total_items),
  CHECK (verified_items + duplicate_items + spam_items <= processed_items)
);

CREATE INDEX idx_source_reliability_score ON source_reliability(reliability_score DESC);

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Function to calculate duplicate similarity
CREATE OR REPLACE FUNCTION calculate_similarity(
  sighting1_id UUID,
  sighting2_id UUID
) RETURNS DECIMAL AS $$
DECLARE
  s1 RECORD;
  s2 RECORD;
  location_distance DOUBLE PRECISION;
  time_diff DOUBLE PRECISION;
  description_similarity DOUBLE PRECISION;
  total_score DECIMAL;
BEGIN
  SELECT * INTO s1 FROM sightings WHERE id = sighting1_id;
  SELECT * INTO s2 FROM sightings WHERE id = sighting2_id;
  
  -- Location similarity (inverse of distance, normalized)
  location_distance := ST_Distance(s1.location, s2.location);
  
  -- Time similarity (inverse of time difference in hours)
  time_diff := ABS(EXTRACT(EPOCH FROM (s1.datetime - s2.datetime))) / 3600.0;
  
  -- Description similarity (using trigram similarity)
  description_similarity := similarity(s1.description, s2.description);
  
  -- Calculate weighted score
  total_score := (
    CASE 
      WHEN location_distance < 1000 THEN 0.40  -- Within 1km
      WHEN location_distance < 10000 THEN 0.30 -- Within 10km
      WHEN location_distance < 50000 THEN 0.20 -- Within 50km
      ELSE 0.10
    END +
    CASE
      WHEN time_diff < 1 THEN 0.30      -- Within 1 hour
      WHEN time_diff < 24 THEN 0.20     -- Within 1 day
      WHEN time_diff < 168 THEN 0.10    -- Within 1 week
      ELSE 0.05
    END +
    (description_similarity * 0.30)
  );
  
  RETURN total_score;
END;
$$ LANGUAGE plpgsql;

-- Function to process raw sighting data
CREATE OR REPLACE FUNCTION process_raw_sighting(raw_id UUID)
RETURNS UUID AS $$
DECLARE
  raw RECORD;
  new_sighting_id UUID;
  geocoded RECORD;
BEGIN
  -- Get raw data
  SELECT * INTO raw FROM raw_sightings WHERE id = raw_id;
  
  IF raw.processed THEN
    RAISE NOTICE 'Raw sighting already processed';
    RETURN raw.sighting_id;
  END IF;
  
  -- Extract and geocode location if needed
  -- This is simplified - in production, call geocoding service
  
  -- Insert into sightings table
  INSERT INTO sightings (
    datetime,
    location,
    address,
    shape,
    duration,
    description,
    tier,
    review_status,
    created_by
  ) VALUES (
    (raw.raw_data->>'datetime')::timestamptz,
    ST_SetSRID(ST_MakePoint(
      (raw.raw_data->>'lng')::double precision,
      (raw.raw_data->>'lat')::double precision
    ), 4326)::geography,
    raw.raw_data->>'address',
    raw.raw_data->>'shape',
    raw.raw_data->>'duration',
    raw.raw_data->>'description',
    'tier3', -- Default tier
    'pending',
    NULL -- System created
  ) RETURNING id INTO new_sighting_id;
  
  -- Update raw_sightings
  UPDATE raw_sightings
  SET 
    processed = TRUE,
    processed_at = NOW(),
    sighting_id = new_sighting_id
  WHERE id = raw_id;
  
  -- Check for duplicates
  PERFORM check_for_duplicates(new_sighting_id);
  
  RETURN new_sighting_id;
END;
$$ LANGUAGE plpgsql;

-- Function to check for duplicates
CREATE OR REPLACE FUNCTION check_for_duplicates(check_sighting_id UUID)
RETURNS INTEGER AS $$
DECLARE
  s RECORD;
  potential_dup RECORD;
  similarity DECIMAL;
  duplicates_found INTEGER := 0;
BEGIN
  SELECT * INTO s FROM sightings WHERE id = check_sighting_id;
  
  -- Find potential duplicates within 50km and 7 days
  FOR potential_dup IN 
    SELECT * FROM sightings 
    WHERE id != check_sighting_id
    AND ST_DWithin(location, s.location, 50000) -- 50km
    AND ABS(EXTRACT(EPOCH FROM (datetime - s.datetime))) < 604800 -- 7 days
  LOOP
    similarity := calculate_similarity(check_sighting_id, potential_dup.id);
    
    IF similarity > 0.70 THEN
      INSERT INTO duplicate_checks (
        sighting_id,
        potential_duplicate_id,
        similarity_score,
        match_type,
        matched_fields
      ) VALUES (
        check_sighting_id,
        potential_dup.id,
        similarity,
        CASE 
          WHEN similarity > 0.95 THEN 'exact'
          WHEN similarity > 0.85 THEN 'near_exact'
          WHEN similarity > 0.75 THEN 'similar'
          ELSE 'possible'
        END,
        ARRAY[]::TEXT[] -- TODO: Determine matched fields
      );
      
      duplicates_found := duplicates_found + 1;
    END IF;
  END LOOP;
  
  RETURN duplicates_found;
END;
$$ LANGUAGE plpgsql;

-- Function to update source reliability
CREATE OR REPLACE FUNCTION update_source_reliability()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO source_reliability (source, total_items)
  VALUES (NEW.source, 1)
  ON CONFLICT (source) DO UPDATE
  SET 
    total_items = source_reliability.total_items + 1,
    last_updated = NOW();
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_reliability_on_raw_insert
  AFTER INSERT ON raw_sightings
  FOR EACH ROW
  EXECUTE FUNCTION update_source_reliability();

-- Function to auto-process raw sightings
CREATE OR REPLACE FUNCTION auto_process_raw_sightings()
RETURNS INTEGER AS $$
DECLARE
  raw RECORD;
  processed_count INTEGER := 0;
BEGIN
  FOR raw IN 
    SELECT id FROM raw_sightings 
    WHERE processed = FALSE 
    ORDER BY scraped_at ASC
    LIMIT 100
  LOOP
    BEGIN
      PERFORM process_raw_sighting(raw.id);
      processed_count := processed_count + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE raw_sightings 
      SET processing_error = SQLERRM 
      WHERE id = raw.id;
    END;
  END LOOP;
  
  RETURN processed_count;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SCHEDULED JOBS (via pg_cron or external scheduler)
-- ============================================================================

-- Process raw sightings every 5 minutes
-- SELECT cron.schedule(
--   'process-raw-sightings',
--   '*/5 * * * *',
--   $$ SELECT auto_process_raw_sightings(); $$
-- );

-- Clean up old crawl jobs (keep last 30 days)
-- SELECT cron.schedule(
--   'cleanup-crawl-jobs',
--   '0 2 * * *',
--   $$ DELETE FROM crawl_jobs WHERE started_at < NOW() - INTERVAL '30 days'; $$
-- );

-- ============================================================================
-- VIEWS
-- ============================================================================

-- View for crawler statistics
CREATE OR REPLACE VIEW crawler_stats AS
SELECT 
  source,
  COUNT(*) as total_jobs,
  SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_jobs,
  SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_jobs,
  SUM(items_found) as total_items_found,
  SUM(items_processed) as total_items_processed,
  AVG(EXTRACT(EPOCH FROM (completed_at - started_at))) as avg_duration_seconds,
  MAX(started_at) as last_run
FROM crawl_jobs
GROUP BY source;

-- View for API health
CREATE OR REPLACE VIEW api_health AS
SELECT 
  api_name,
  COUNT(*) as total_polls,
  SUM(CASE WHEN success THEN 1 ELSE 0 END) as successful_polls,
  ROUND(
    100.0 * SUM(CASE WHEN success THEN 1 ELSE 0 END) / COUNT(*), 
    2
  ) as success_rate,
  AVG(response_time_ms) as avg_response_time_ms,
  MAX(polled_at) as last_poll,
  COUNT(CASE WHEN polled_at > NOW() - INTERVAL '1 hour' THEN 1 END) as polls_last_hour
FROM api_polls
GROUP BY api_name;

-- View for duplicate detection summary
CREATE OR REPLACE VIEW duplicate_summary AS
SELECT 
  match_type,
  COUNT(*) as total_matches,
  COUNT(CASE WHEN reviewed THEN 1 END) as reviewed,
  COUNT(CASE WHEN is_duplicate THEN 1 END) as confirmed_duplicates,
  AVG(similarity_score) as avg_similarity
FROM duplicate_checks
GROUP BY match_type
ORDER BY avg_similarity DESC;

-- ============================================================================
-- RLS POLICIES FOR NEW TABLES
-- ============================================================================

-- Crawl jobs - admin only
ALTER TABLE crawl_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view crawl jobs"
ON crawl_jobs FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users 
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Raw sightings - admin only
ALTER TABLE raw_sightings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view raw sightings"
ON raw_sightings FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users 
    WHERE admin_users.user_id = auth.uid()
  )
);

-- API polls - admin only
ALTER TABLE api_polls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view api polls"
ON api_polls FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users 
    WHERE admin_users.user_id = auth.uid()
  )
);

-- Duplicate checks - admin only
ALTER TABLE duplicate_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage duplicates"
ON duplicate_checks FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_users 
    WHERE admin_users.user_id = auth.uid()
  )
);

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON TABLE crawl_jobs IS 'Tracks web crawling jobs and their status';
COMMENT ON TABLE raw_sightings IS 'Stores raw scraped data before processing';
COMMENT ON TABLE api_polls IS 'History of API polling activities';
COMMENT ON TABLE duplicate_checks IS 'Tracks potential duplicate sightings';
COMMENT ON TABLE geocoding_cache IS 'Caches geocoding results to reduce API calls';
COMMENT ON TABLE source_reliability IS 'Tracks reliability metrics for each data source';

COMMENT ON FUNCTION calculate_similarity IS 'Calculates similarity score between two sightings';
COMMENT ON FUNCTION process_raw_sighting IS 'Processes raw sighting data into structured sighting';
COMMENT ON FUNCTION check_for_duplicates IS 'Checks a sighting for potential duplicates';
COMMENT ON FUNCTION auto_process_raw_sightings IS 'Batch processes unprocessed raw sightings';
