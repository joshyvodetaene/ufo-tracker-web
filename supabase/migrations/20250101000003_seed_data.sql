-- Seed data for development and testing
-- This migration is optional and can be skipped in production

-- Note: In development, you may want to create test users via Supabase Auth UI first
-- Then insert their UUIDs below

-- Sample admin user (replace with actual user ID after signup)
-- INSERT INTO admin_users (user_id, role)
-- VALUES ('00000000-0000-0000-0000-000000000000', 'super_admin');

-- Sample sightings data
INSERT INTO sightings (
  datetime,
  location,
  address,
  shape,
  duration,
  description,
  witness_name,
  tier,
  review_status
) VALUES
(
  '2024-12-15 21:30:00+00',
  ST_SetSRID(ST_MakePoint(-122.3321, 47.6062), 4326)::geography,
  'Seattle, WA, USA',
  'triangle',
  '5 minutes',
  'Three bright lights in a triangular formation moving silently across the night sky. The object was massive, estimated to be about the size of a football field. It hovered for approximately 2 minutes before accelerating at incredible speed and disappearing. No sound was heard during the entire encounter.',
  'John D.',
  'tier1',
  'reviewed'
),
(
  '2024-12-20 19:45:00+00',
  ST_SetSRID(ST_MakePoint(-118.2437, 34.0522), 4326)::geography,
  'Los Angeles, CA, USA',
  'sphere',
  '10 minutes',
  'Glowing orange sphere observed hovering over the downtown area. The object pulsated with light and performed erratic movements including sudden stops and 90-degree turns. Multiple witnesses reported the same sighting. Lasted approximately 10 minutes before ascending rapidly and vanishing.',
  'Anonymous',
  'tier2',
  'reviewed'
),
(
  '2024-12-22 02:15:00+00',
  ST_SetSRID(ST_MakePoint(-87.6298, 41.8781), 4326)::geography,
  'Chicago, IL, USA',
  'disc',
  '3 minutes',
  'Classic disc-shaped craft with rotating lights around the perimeter. Witnessed while driving on the highway. The object appeared to be metallic and reflected the moonlight. It performed a series of rapid maneuvers before shooting straight up into the clouds at an impossible speed.',
  'Sarah M.',
  'tier1',
  'reviewed'
),
(
  '2024-12-25 23:00:00+00',
  ST_SetSRID(ST_MakePoint(-0.1276, 51.5074), 4326)::geography,
  'London, UK',
  'formation',
  '15 minutes',
  'Formation of seven lights moving in perfect synchronization across the night sky. The lights maintained consistent spacing and performed coordinated movements. No aircraft navigation lights were visible. The formation eventually dispersed with each light departing in different directions.',
  'Anonymous',
  'tier2',
  'reviewed'
),
(
  '2025-01-01 00:30:00+00',
  ST_SetSRID(ST_MakePoint(139.6917, 35.6895), 4326)::geography,
  'Tokyo, Japan',
  'light',
  '20 minutes',
  'Extremely bright white light moving in a zigzag pattern over the city. The light was brighter than any star and made sudden directional changes that would be impossible for conventional aircraft. Multiple videos were recorded by different witnesses showing the same phenomenon.',
  'Yuki T.',
  'tier3',
  'reviewed'
),
(
  '2025-01-03 18:30:00+00',
  ST_SetSRID(ST_MakePoint(-43.1729, -22.9068), 4326)::geography,
  'Rio de Janeiro, Brazil',
  'cigar',
  '8 minutes',
  'Long cylindrical object observed hovering above Copacabana Beach at sunset. The object was dark against the sky and appeared to be quite large. It remained stationary for several minutes before slowly moving northward and eventually accelerating out of sight.',
  'Carlos R.',
  'tier3',
  'reviewed'
),
(
  '2025-01-05 14:20:00+00',
  ST_SetSRID(ST_MakePoint(151.2093, -33.8688), 4326)::geography,
  'Sydney, Australia',
  'sphere',
  '2 minutes',
  'Silver metallic sphere observed in broad daylight. The object was highly reflective and appeared to be rotating. It was visible for about 2 minutes before it shot upward at incredible speed and vanished into the blue sky. Weather was clear with excellent visibility.',
  'Anonymous',
  'tier2',
  'reviewed'
),
(
  '2025-01-06 20:00:00+00',
  ST_SetSRID(ST_MakePoint(2.3522, 48.8566), 4326)::geography,
  'Paris, France',
  'chevron',
  '6 minutes',
  'V-shaped craft with dim lights along the edges silently glided over the city. The object was enormous and blocked out stars as it passed overhead. Multiple witnesses reported feeling a strange vibration as it passed. The craft disappeared behind clouds and was not seen again.',
  'Marie L.',
  'tier1',
  'reviewed'
),
(
  '2025-01-07 03:45:00+00',
  ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326)::geography,
  'New Delhi, India',
  'other',
  '12 minutes',
  'Irregular shaped object with constantly changing colors - red, green, blue, and white. The object moved erratically and appeared to respond to observer attention. When people pointed at it, it would change direction or color. Very unusual behavior unlike any known aircraft or natural phenomenon.',
  'Raj P.',
  'tier3',
  'reviewed'
),
(
  '2025-01-08 22:15:00+00',
  ST_SetSRID(ST_MakePoint(-99.1332, 19.4326), 4326)::geography,
  'Mexico City, Mexico',
  'triangle',
  '4 minutes',
  'Large black triangular craft with three lights at each corner and one red light in the center. The craft moved slowly and silently overhead. Estimated to be at least 100 meters across. Multiple witnesses including police officers observed the object. It eventually accelerated and disappeared.',
  'Anonymous',
  'tier2',
  'reviewed'
);

-- Sample comments
-- Note: These require actual user IDs from auth.users
-- INSERT INTO comments (sighting_id, user_id, content)
-- SELECT 
--   s.id,
--   '00000000-0000-0000-0000-000000000000', -- Replace with actual user ID
--   'I saw something similar in the same area around the same time!'
-- FROM sightings s
-- WHERE s.address LIKE '%Seattle%'
-- LIMIT 1;

-- Update statistics
SELECT refresh_sightings_analytics();

-- Comments
COMMENT ON COLUMN sightings.datetime IS 'Sample sighting data for development and testing';
