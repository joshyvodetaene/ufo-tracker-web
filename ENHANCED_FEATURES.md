# Enhanced Features - UFO Sightings Tracker

## 🎯 Neue Anforderungen

### 1. Vereinfachtes UI Design
- **Ein-Klick-Zugriff**: Ein prominenter Button zeigt alle aktuellen Sichtungen
- **Google Maps Integration**: Statt Leaflet, mit User-Standort als Mittelpunkt
- **Schlichtes Design**: Minimalistisch, fokussiert auf Funktionalität

### 2. Automatische Datenerfassung
- **Webcrawler Service**: Läuft im Hintergrund, sucht kontinuierlich nach neuen Sichtungen
- **Multi-API Integration**: Automatische Abfrage aller verfügbaren APIs
- **Echtzeit-Updates**: Neue Sichtungen erscheinen sofort auf der Karte

### 3. Datenquellen-Integration
- NUFORC Scraping
- Enigma Labs (soweit möglich)
- NASA Fireball API
- Space-Track.org
- CelesTrak
- OpenSky Network
- Reddit UFO Communities
- Twitter/X UFO Hashtags
- News Websites

## 📁 Neue Projektstruktur

```
ufo-sightings/
├── src/                      # Frontend (React)
│   ├── components/
│   │   ├── Map/
│   │   │   └── GoogleMapView.tsx
│   │   └── ShowAllButton.tsx
│   └── pages/
│       └── SimpleMap.tsx
├── services/                 # Backend Services
│   ├── webcrawler/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   └── src/
│   │       ├── index.ts
│   │       ├── crawlers/
│   │       │   ├── nuforc-crawler.ts
│   │       │   ├── reddit-crawler.ts
│   │       │   ├── twitter-crawler.ts
│   │       │   └── news-crawler.ts
│   │       └── processors/
│   │           └── sighting-processor.ts
│   └── api-poller/
│       ├── Dockerfile
│       ├── package.json
│       └── src/
│           ├── index.ts
│           └── pollers/
│               ├── nasa-poller.ts
│               ├── spacetrack-poller.ts
│               ├── celestrak-poller.ts
│               └── opensky-poller.ts
└── supabase/
    ├── migrations/
    │   └── 20250101000004_webcrawler_tables.sql
    └── functions/
        ├── process-crawled-data/
        └── deduplicate-sightings/
```

## 🚀 Implementation Plan

### Phase 1: Google Maps Integration
1. Google Maps API Setup
2. User Geolocation
3. Simple Map View
4. "Show All" Button

### Phase 2: Webcrawler Service
1. Docker Container Setup
2. NUFORC Scraper
3. Reddit API Integration
4. Twitter/X API Integration
5. News Aggregation

### Phase 3: API Polling Service
1. NASA Fireball Poller
2. Space-Track.org Poller
3. CelesTrak Poller
4. OpenSky Network Poller

### Phase 4: Data Processing Pipeline
1. Deduplication Logic
2. Geocoding Service
3. Automatic Classification
4. Quality Scoring

## 🔧 Technical Stack

### Frontend
- React 18 + TypeScript
- Google Maps JavaScript API
- Tailwind CSS
- React Query

### Backend Services
- Node.js 20+ / Deno
- Puppeteer / Playwright (Web Scraping)
- Cheerio (HTML Parsing)
- Bull Queue (Job Processing)
- Redis (Caching & Queue)

### Infrastructure
- Supabase (Database + Auth + Realtime)
- Docker (Containerization)
- GitHub Actions (CI/CD)
- Railway / Fly.io (Service Hosting)

### Deployment Options
1. **Option A: Supabase Edge Functions**
   - Serverless
   - Auto-scaling
   - Direct DB access
   
2. **Option B: Separate Services**
   - Docker containers
   - More control
   - Better for heavy scraping

## 📊 Database Schema Extensions

### New Tables

```sql
-- Crawl Jobs Tracking
CREATE TABLE crawl_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL, -- 'nuforc', 'reddit', 'twitter', 'nasa'
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT DEFAULT 'running', -- running, completed, failed
  items_found INTEGER DEFAULT 0,
  items_processed INTEGER DEFAULT 0,
  errors JSONB,
  metadata JSONB
);

-- Raw Scraped Data (before processing)
CREATE TABLE raw_sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL,
  source_url TEXT,
  raw_data JSONB NOT NULL,
  scraped_at TIMESTAMPTZ DEFAULT NOW(),
  processed BOOLEAN DEFAULT FALSE,
  processed_at TIMESTAMPTZ,
  sighting_id UUID REFERENCES sightings(id)
);

-- API Poll History
CREATE TABLE api_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  api_name TEXT NOT NULL,
  polled_at TIMESTAMPTZ DEFAULT NOW(),
  success BOOLEAN DEFAULT TRUE,
  items_fetched INTEGER DEFAULT 0,
  error_message TEXT,
  next_poll_at TIMESTAMPTZ
);

-- Duplicate Detection
CREATE TABLE duplicate_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_id UUID REFERENCES sightings(id),
  potential_duplicate_id UUID REFERENCES sightings(id),
  similarity_score DECIMAL(3,2), -- 0.00 to 1.00
  matched_fields TEXT[], -- location, datetime, description
  checked_at TIMESTAMPTZ DEFAULT NOW(),
  reviewed BOOLEAN DEFAULT FALSE
);
```

## 🌐 Google Maps Integration

### API Setup
```typescript
// src/lib/google-maps.ts
import { Loader } from '@googlemaps/js-api-loader';

const loader = new Loader({
  apiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
  version: 'weekly',
  libraries: ['places', 'geometry', 'marker']
});

export default loader;
```

### Map Component
```typescript
// src/components/Map/GoogleMapView.tsx
import { useEffect, useRef, useState } from 'react';
import loader from '@/lib/google-maps';

export function GoogleMapView({ sightings }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [userLocation, setUserLocation] = useState<{lat: number, lng: number} | null>(null);

  // Get user location
  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
      },
      (error) => {
        console.error('Error getting location:', error);
        // Fallback to default location
        setUserLocation({ lat: 47.6062, lng: -122.3321 }); // Seattle
      }
    );
  }, []);

  // Initialize map
  useEffect(() => {
    if (!mapRef.current || !userLocation) return;

    loader.load().then(() => {
      const mapInstance = new google.maps.Map(mapRef.current!, {
        center: userLocation,
        zoom: 10,
        mapId: 'UFO_SIGHTINGS_MAP',
        disableDefaultUI: false,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false
      });

      // Add user location marker
      new google.maps.Marker({
        position: userLocation,
        map: mapInstance,
        title: 'Your Location',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#4285F4',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2
        }
      });

      setMap(mapInstance);
    });
  }, [userLocation]);

  // Add sighting markers
  useEffect(() => {
    if (!map || !sightings) return;

    sightings.forEach(sighting => {
      const marker = new google.maps.Marker({
        position: { lat: sighting.lat, lng: sighting.lng },
        map,
        title: sighting.shape,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 6,
          fillColor: getTierColor(sighting.tier),
          fillOpacity: 0.8,
          strokeColor: '#ffffff',
          strokeWeight: 1
        }
      });

      // Info window on click
      marker.addListener('click', () => {
        const infoWindow = new google.maps.InfoWindow({
          content: `
            <div class="p-2">
              <h3 class="font-bold">${sighting.shape}</h3>
              <p class="text-sm">${new Date(sighting.datetime).toLocaleDateString()}</p>
              <p class="text-sm">${sighting.address}</p>
            </div>
          `
        });
        infoWindow.open(map, marker);
      });
    });
  }, [map, sightings]);

  return <div ref={mapRef} className="w-full h-full" />;
}

function getTierColor(tier: string): string {
  const colors = {
    tier1: '#EF4444',
    tier2: '#F97316',
    tier3: '#EAB308',
    tier4: '#3B82F6',
    spam: '#6B7280'
  };
  return colors[tier] || colors.tier3;
}
```

## 🤖 Webcrawler Service

### Architecture
```
Webcrawler Service (Node.js/Deno)
├── Scheduler (Cron Jobs)
│   └── Run every hour
├── Crawlers
│   ├── NUFORC Scraper (Puppeteer)
│   ├── Reddit Bot (PRAW/Snoowrap)
│   ├── Twitter Scraper (Twitter API v2)
│   └── News Aggregator (NewsAPI)
├── Data Processor
│   ├── Extract sighting details
│   ├── Geocode location
│   ├── Deduplicate
│   └── Quality check
└── Supabase Client
    └── Insert to raw_sightings table
```

### NUFORC Crawler Example
```typescript
// services/webcrawler/src/crawlers/nuforc-crawler.ts
import puppeteer from 'puppeteer';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

export async function crawlNUFORC() {
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();

  try {
    // Visit NUFORC database
    await page.goto('https://nuforc.org/databank/');
    
    // Wait for data to load
    await page.waitForSelector('.sighting-row');

    // Extract sightings
    const sightings = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.sighting-row'));
      return rows.map(row => ({
        datetime: row.querySelector('.datetime')?.textContent,
        location: row.querySelector('.location')?.textContent,
        shape: row.querySelector('.shape')?.textContent,
        description: row.querySelector('.summary')?.textContent,
        url: row.querySelector('a')?.href
      }));
    });

    console.log(`Found ${sightings.length} new sightings from NUFORC`);

    // Store in raw_sightings table
    const { data, error } = await supabase
      .from('raw_sightings')
      .insert(
        sightings.map(s => ({
          source: 'nuforc',
          source_url: s.url,
          raw_data: s
        }))
      );

    if (error) throw error;

    return sightings.length;
  } catch (error) {
    console.error('NUFORC crawl failed:', error);
    throw error;
  } finally {
    await browser.close();
  }
}
```

### Reddit Crawler
```typescript
// services/webcrawler/src/crawlers/reddit-crawler.ts
import snoowrap from 'snoowrap';
import { createClient } from '@supabase/supabase-js';

const reddit = new snoowrap({
  userAgent: 'UFO Sightings Tracker',
  clientId: process.env.REDDIT_CLIENT_ID!,
  clientSecret: process.env.REDDIT_CLIENT_SECRET!,
  username: process.env.REDDIT_USERNAME!,
  password: process.env.REDDIT_PASSWORD!
});

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

export async function crawlReddit() {
  const subreddits = ['UFOs', 'UFObelievers', 'aliens', 'HighStrangeness'];
  let totalPosts = 0;

  for (const sub of subreddits) {
    try {
      // Get latest posts
      const posts = await reddit.getSubreddit(sub).getNew({ limit: 100 });

      const sightingPosts = posts.filter(post => {
        const text = `${post.title} ${post.selftext}`.toLowerCase();
        return text.includes('sighting') || 
               text.includes('saw') || 
               text.includes('spotted') ||
               text.includes('ufo') ||
               text.includes('uap');
      });

      // Store in database
      for (const post of sightingPosts) {
        await supabase.from('raw_sightings').insert({
          source: 'reddit',
          source_url: `https://reddit.com${post.permalink}`,
          raw_data: {
            title: post.title,
            body: post.selftext,
            author: post.author.name,
            created: post.created_utc,
            score: post.score,
            subreddit: sub
          }
        });
      }

      totalPosts += sightingPosts.length;
      console.log(`Found ${sightingPosts.length} potential sightings from r/${sub}`);
    } catch (error) {
      console.error(`Failed to crawl r/${sub}:`, error);
    }
  }

  return totalPosts;
}
```

## 📡 API Polling Service

### Polling Schedule
```typescript
// services/api-poller/src/index.ts
import cron from 'node-cron';
import { pollNASAFireballs } from './pollers/nasa-poller';
import { pollSpaceTrack } from './pollers/spacetrack-poller';
import { pollCelesTrak } from './pollers/celestrak-poller';
import { pollOpenSky } from './pollers/opensky-poller';

// Run NASA Fireball API every hour
cron.schedule('0 * * * *', async () => {
  console.log('Polling NASA Fireball API...');
  await pollNASAFireballs();
});

// Run Space-Track every 6 hours
cron.schedule('0 */6 * * *', async () => {
  console.log('Polling Space-Track.org...');
  await pollSpaceTrack();
});

// Run CelesTrak every 3 hours
cron.schedule('0 */3 * * *', async () => {
  console.log('Polling CelesTrak...');
  await pollCelesTrak();
});

// Run OpenSky every 15 minutes (for recent data)
cron.schedule('*/15 * * * *', async () => {
  console.log('Polling OpenSky Network...');
  await pollOpenSky();
});

console.log('API Polling Service started');
```

### NASA Poller Implementation
```typescript
// services/api-poller/src/pollers/nasa-poller.ts
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

export async function pollNASAFireballs() {
  try {
    const today = new Date();
    const lastWeek = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);

    const startDate = lastWeek.toISOString().split('T')[0];
    const endDate = today.toISOString().split('T')[0];

    const response = await fetch(
      `https://ssd-api.jpl.nasa.gov/fireball.api?date-min=${startDate}&date-max=${endDate}&req-loc=true`
    );

    if (!response.ok) {
      throw new Error(`NASA API error: ${response.status}`);
    }

    const data = await response.json();
    
    if (!data.data || data.data.length === 0) {
      console.log('No new fireballs found');
      return 0;
    }

    // Process fireballs
    const fireballs = data.data.map((entry: any[]) => ({
      source: 'nasa_fireball',
      source_url: 'https://cneos.jpl.nasa.gov/fireballs/',
      raw_data: {
        datetime: entry[0],
        energy: entry[1],
        lat: entry[3],
        lng: entry[4],
        altitude: entry[5],
        velocity: entry[6]
      }
    }));

    // Insert into raw_sightings
    const { data: inserted, error } = await supabase
      .from('raw_sightings')
      .insert(fireballs)
      .select();

    if (error) throw error;

    // Log poll
    await supabase.from('api_polls').insert({
      api_name: 'nasa_fireball',
      success: true,
      items_fetched: fireballs.length
    });

    console.log(`Inserted ${fireballs.length} NASA fireballs`);
    return fireballs.length;
  } catch (error) {
    console.error('NASA polling failed:', error);
    
    await supabase.from('api_polls').insert({
      api_name: 'nasa_fireball',
      success: false,
      error_message: error.message
    });

    return 0;
  }
}
```

## 🎨 Simplified UI Design

### Main Page - Ultra Simple
```typescript
// src/pages/SimpleMap.tsx
import { useState } from 'react';
import { GoogleMapView } from '@/components/Map/GoogleMapView';
import { useSightings } from '@/hooks/useSightings';

export default function SimpleMap() {
  const [showAll, setShowAll] = useState(false);
  const { data: sightings, isLoading } = useSightings({
    enabled: showAll,
    limit: 1000
  });

  return (
    <div className="relative w-screen h-screen">
      {/* Map - Full Screen */}
      <GoogleMapView 
        sightings={showAll ? sightings : []} 
      />

      {/* Floating "Show All" Button */}
      <button
        onClick={() => setShowAll(!showAll)}
        className="absolute top-4 left-1/2 transform -translate-x-1/2 
                   bg-blue-600 hover:bg-blue-700 text-white font-bold 
                   py-4 px-8 rounded-full shadow-lg text-lg z-10
                   transition-all duration-200 hover:scale-105"
      >
        {showAll ? 'Hide Sightings' : 'Show All Sightings'}
      </button>

      {/* Optional: Stats overlay */}
      {showAll && sightings && (
        <div className="absolute bottom-4 left-4 bg-white/90 backdrop-blur 
                        p-4 rounded-lg shadow-lg z-10">
          <p className="text-sm font-medium text-gray-700">
            Showing {sightings.length} sightings
          </p>
        </div>
      )}

      {/* Loading indicator */}
      {isLoading && (
        <div className="absolute top-20 left-1/2 transform -translate-x-1/2 
                        bg-white/90 p-3 rounded-full shadow-lg z-10">
          <div className="animate-spin h-6 w-6 border-2 border-blue-600 
                          border-t-transparent rounded-full" />
        </div>
      )}
    </div>
  );
}
```

## 🐳 Docker Setup

### Webcrawler Service
```dockerfile
# services/webcrawler/Dockerfile
FROM node:20-alpine

WORKDIR /app

# Install Chrome dependencies
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    freetype-dev \
    harfbuzz \
    ca-certificates \
    ttf-freefont

# Tell Puppeteer to use installed Chrome
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

COPY package*.json ./
RUN npm ci --only=production

COPY . .

CMD ["node", "dist/index.js"]
```

### API Poller Service
```dockerfile
# services/api-poller/Dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

CMD ["node", "dist/index.js"]
```

### Docker Compose
```yaml
# docker-compose.yml
version: '3.8'

services:
  webcrawler:
    build: ./services/webcrawler
    environment:
      - SUPABASE_URL=${SUPABASE_URL}
      - SUPABASE_SERVICE_KEY=${SUPABASE_SERVICE_KEY}
      - REDDIT_CLIENT_ID=${REDDIT_CLIENT_ID}
      - REDDIT_CLIENT_SECRET=${REDDIT_CLIENT_SECRET}
      - TWITTER_BEARER_TOKEN=${TWITTER_BEARER_TOKEN}
    restart: unless-stopped

  api-poller:
    build: ./services/api-poller
    environment:
      - SUPABASE_URL=${SUPABASE_URL}
      - SUPABASE_SERVICE_KEY=${SUPABASE_SERVICE_KEY}
      - NASA_API_KEY=${NASA_API_KEY}
      - SPACETRACK_USERNAME=${SPACETRACK_USERNAME}
      - SPACETRACK_PASSWORD=${SPACETRACK_PASSWORD}
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data

volumes:
  redis-data:
```

## 📦 Environment Variables (Updated)

```env
# Supabase
VITE_SUPABASE_URL=your-supabase-url
VITE_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-role-key

# Google Maps
VITE_GOOGLE_MAPS_API_KEY=your-google-maps-key

# NASA
NASA_API_KEY=your-nasa-key

# Space-Track
SPACETRACK_USERNAME=your-username
SPACETRACK_PASSWORD=your-password

# Reddit
REDDIT_CLIENT_ID=your-client-id
REDDIT_CLIENT_SECRET=your-client-secret
REDDIT_USERNAME=your-username
REDDIT_PASSWORD=your-password

# Twitter/X
TWITTER_BEARER_TOKEN=your-bearer-token

# Optional: News API
NEWS_API_KEY=your-newsapi-key
```

## 🚀 Deployment

### Option 1: Railway.app
```bash
# Deploy both services to Railway
railway up
```

### Option 2: Fly.io
```bash
# Webcrawler
cd services/webcrawler
fly launch
fly deploy

# API Poller
cd services/api-poller
fly launch
fly deploy
```

### Option 3: Self-hosted (VPS)
```bash
# On your server
git clone your-repo
cd ufo-sightings
docker-compose up -d
```

## 📊 Monitoring & Maintenance

### Health Check Endpoints
```typescript
// Add to both services
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

app.get('/stats', async (req, res) => {
  const stats = await supabase
    .from('crawl_jobs')
    .select('source, status, items_found')
    .order('started_at', { ascending: false })
    .limit(10);

  res.json(stats);
});
```

### Monitoring Dashboard (in Admin Panel)
- Crawl job success rate
- Items processed per hour
- API poll status
- Error logs
- Duplicate detection rate

## 🎯 Next Steps

1. ✅ Setup Google Maps API
2. ✅ Create simple one-button UI
3. ⬜ Deploy Webcrawler service
4. ⬜ Deploy API Poller service
5. ⬜ Configure cron schedules
6. ⬜ Test duplicate detection
7. ⬜ Add monitoring dashboard
8. ⬜ Scale services as needed

## 📝 Notes

- **Rate Limits**: Be careful with API rate limits, implement exponential backoff
- **Legal**: Ensure web scraping complies with websites' Terms of Service
- **Deduplication**: Critical to avoid cluttering database with duplicates
- **Cost**: Google Maps API has usage costs, monitor carefully
- **Performance**: Use Redis for caching to reduce DB load
