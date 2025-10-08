-- Create geocoding_cache table for caching location lookup results
CREATE TABLE geocoding_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query TEXT NOT NULL,
  query_hash TEXT NOT NULL UNIQUE,
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  formatted_address TEXT,
  address_components JSONB,
  provider TEXT NOT NULL DEFAULT 'google', -- 'google', 'nominatim'
  confidence_score DECIMAL(3, 2) CHECK (confidence_score >= 0 AND confidence_score <= 1),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ DEFAULT NOW(),
  usage_count INTEGER DEFAULT 1,

  -- Constraints
  CONSTRAINT valid_coordinates CHECK (
    latitude >= -90 AND latitude <= 90 AND
    longitude >= -180 AND longitude <= 180
  ),
  CONSTRAINT non_empty_query CHECK (char_length(trim(query)) > 0)
);

-- Create indexes for performance
CREATE INDEX idx_geocoding_cache_query_hash ON geocoding_cache (query_hash);
CREATE INDEX idx_geocoding_cache_provider ON geocoding_cache (provider);
CREATE INDEX idx_geocoding_cache_last_used ON geocoding_cache (last_used_at DESC);
CREATE INDEX idx_geocoding_cache_location ON geocoding_cache USING GIST (
  ST_Point(longitude, latitude, 4326)
);

-- Function to generate query hash
CREATE OR REPLACE FUNCTION generate_query_hash(query_text TEXT)
RETURNS TEXT AS $$
BEGIN
  RETURN encode(sha256(lower(trim(query_text))::bytea), 'hex');
END;
$$ LANGUAGE plpgsql;

-- Function to update usage statistics
CREATE OR REPLACE FUNCTION update_geocoding_usage()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_used_at = NOW();
  NEW.usage_count = NEW.usage_count + 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update usage when cache entry is used
CREATE TRIGGER update_geocoding_usage_stats
  BEFORE UPDATE ON geocoding_cache
  FOR EACH ROW
  WHEN (OLD.last_used_at IS DISTINCT FROM NEW.last_used_at)
  EXECUTE FUNCTION update_geocoding_usage();

-- Function to clean up old cache entries (keep entries for 1 year)
CREATE OR REPLACE FUNCTION cleanup_geocoding_cache()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM geocoding_cache
  WHERE last_used_at < NOW() - INTERVAL '1 year';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to get cached geocoding result
CREATE OR REPLACE FUNCTION get_cached_geocoding(query_text TEXT)
RETURNS TABLE (
  id UUID,
  query TEXT,
  query_hash TEXT,
  latitude DECIMAL,
  longitude DECIMAL,
  formatted_address TEXT,
  address_components JSONB,
  provider TEXT,
  confidence_score DECIMAL,
  created_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  usage_count INTEGER
) AS $$
DECLARE
  hash_value TEXT;
BEGIN
  hash_value := generate_query_hash(query_text);

  RETURN QUERY
  UPDATE geocoding_cache
  SET last_used_at = NOW(),
      usage_count = usage_count + 1
  WHERE query_hash = hash_value
  RETURNING *;

  IF NOT FOUND THEN
    -- Return empty result if not cached
    RETURN;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to cache geocoding result
CREATE OR REPLACE FUNCTION cache_geocoding_result(
  query_text TEXT,
  lat DECIMAL,
  lng DECIMAL,
  formatted_addr TEXT DEFAULT NULL,
  address_components JSONB DEFAULT NULL,
  provider_name TEXT DEFAULT 'google',
  confidence DECIMAL DEFAULT 0.5
)
RETURNS UUID AS $$
DECLARE
  result_id UUID;
  hash_value TEXT;
BEGIN
  hash_value := generate_query_hash(query_text);

  INSERT INTO geocoding_cache (
    query,
    query_hash,
    latitude,
    longitude,
    formatted_address,
    address_components,
    provider,
    confidence_score
  ) VALUES (
    query_text,
    hash_value,
    lat,
    lng,
    formatted_addr,
    address_components,
    provider_name,
    confidence
  )
  ON CONFLICT (query_hash) DO UPDATE SET
    last_used_at = NOW(),
    usage_count = geocoding_cache.usage_count + 1
  RETURNING id INTO result_id;

  RETURN result_id;
END;
$$ LANGUAGE plpgsql;

-- Comments
COMMENT ON TABLE geocoding_cache IS 'Cache for geocoding results to reduce API calls and improve performance';
COMMENT ON COLUMN geocoding_cache.query_hash IS 'SHA-256 hash of the normalized query for deduplication';
COMMENT ON COLUMN geocoding_cache.provider IS 'Geocoding service provider (google, nominatim)';
COMMENT ON COLUMN geocoding_cache.confidence_score IS 'Confidence score from the geocoding provider (0-1)';