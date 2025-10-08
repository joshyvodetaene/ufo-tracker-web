# Product Requirements Document
## UFO & Space Anomaly Tracking Platform

**Version:** 1.0  
**Datum:** 08.10.2025  
**Erstellt für:** Claude Code & Build Automation

---

## 1. Executive Summary

Eine minimalistische Web-Plattform zur Aggregation, Visualisierung und Echtzeitüberwachung von UFO-Sichtungen und Space-Anomalien weltweit. Die Plattform kombiniert automatisiertes Web-Scraping mit API-Integration und stellt alle Daten geografisch auf einer interaktiven Karte dar.

---

## 2. Projektziele

### 2.1 Primäre Ziele
- Zentrale Anlaufstelle für aktuelle UFO- und Space-Anomalie-Daten
- Echtzeit-Aggregation aus mehreren Datenquellen
- Intuitive geografische Visualisierung
- Minimale User-Interaktion erforderlich (One-Click-Access)

### 2.2 Erfolgskriterien
- Datenaktualität: < 30 Minuten Verzögerung
- Page Load Time: < 2 Sekunden
- Mobile-responsive Design
- 99% Uptime für Background-Services

---

## 3. Tech Stack

### 3.1 Frontend
- **Framework:** React 18+ mit Vite
- **UI Library:** TailwindCSS (minimalistisches Design)
- **Maps:** Google Maps JavaScript API
- **State Management:** Zustand oder React Query
- **Build Tool:** Vite

### 3.2 Backend
- **Runtime:** Node.js 20+ / Bun
- **API Framework:** Express.js oder Hono
- **Database:** Supabase (PostgreSQL + Real-time subscriptions)
- **Background Jobs:** BullMQ + Redis oder Supabase Edge Functions

### 3.3 Crawler & Data Processing
- **Web Scraping:** Puppeteer oder Cheerio
- **Job Scheduler:** node-cron oder Supabase pg_cron
- **Rate Limiting:** Bottleneck.js
- **Data Validation:** Zod

### 3.4 Infrastructure
- **Hosting Frontend:** Vercel oder Cloudflare Pages
- **Hosting Backend:** Railway, Fly.io oder Supabase Edge Functions
- **Database:** Supabase (managed PostgreSQL)
- **Monitoring:** Sentry + Supabase Logs

---

## 4. Funktionale Anforderungen

### 4.1 User Interface

#### 4.1.1 Landing Page
```
LAYOUT:
┌─────────────────────────────────────┐
│  [Logo] UFO Tracker        [Status] │
├─────────────────────────────────────┤
│                                     │
│         [Google Map View]           │
│    (User Location = Center)         │
│                                     │
│  [Button: Aktuelle Sichtungen]      │
│                                     │
└─────────────────────────────────────┘
```

**Features:**
- Automatische Geolocation des Users (Browser API)
- Fallback: Standardlocation (z.B. Schweiz/Deutschland)
- Dark Mode als Standard
- Minimale Navigation

#### 4.1.2 Map Features
- **Marker:** Verschiedene Icons für Kategorien
  - UFO-Sichtungen (klassisch)
  - Space-Anomalien (Satelliten, Meteor, etc.)
  - Regierungsberichte
- **Marker-Clustering:** Bei Zoom-out
- **Info-Window beim Klick:**
  - Datum/Uhrzeit
  - Beschreibung (max 200 Zeichen)
  - Quelle (Link)
  - Entfernung zum User
- **Filter-Optionen (optional):**
  - Zeitraum (24h, 7d, 30d, All)
  - Kategorie-Filter

#### 4.1.3 "Aktuelle Sichtungen" Button
- Single-Click zeigt alle neuen Einträge (letzten 24h)
- Optional: Animation/Highlight für neue Marker
- Loading-Indicator während Datenabruf

### 4.2 Backend Services

#### 4.2.1 Web Crawler Service
**Zweck:** Kontinuierliches Scraping relevanter Websites

**Quellen (Beispiele):**
- NUFORC (National UFO Reporting Center)
- MUFON Case Files
- NASA Anomaly Reports
- Reddit r/UFOs (via Pushshift API)
- Twitter/X UFO-Hashtags (via API)

**Spezifikationen:**
- **Scheduler:** Alle 15-30 Minuten
- **Error Handling:** Retry-Logic mit exponential backoff (max 3 retries)
- **Duplicate Detection:** SHA-256 Hash von (date + location + description)
- **Data Normalization:** 
  - Datum → ISO 8601 mit Timezone
  - Location → Lat/Long (Geocoding via Google Maps API + Caching)
  - Text → UTF-8, sanitized HTML (DOMPurify)
- **Rate Limiting:** Per-Source konfigurierbar (Bottleneck.js)
- **User-Agent Rotation:** Verhindert Blocking
- **Proxy Support:** Optional für robustes Scraping

**Scraping-Targets im Detail:**

##### Target 1: NUFORC Databank
```typescript
interface NUFORCScraperConfig {
  url: 'https://nuforc.org/databank/',
  method: 'Cheerio (static HTML)',
  frequency: '30 min',
  selectors: {
    table: 'table tbody tr',
    cells: {
      date: 'td:nth-child(1)',
      city: 'td:nth-child(2)',
      state: 'td:nth-child(3)',
      country: 'td:nth-child(4)',
      shape: 'td:nth-child(5)',
      duration: 'td:nth-child(6)',
      summary: 'td:nth-child(7)',
      posted: 'td:nth-child(8)'
    }
  },
  transform: {
    location: 'city + ", " + state + ", " + country',
    geocode: true
  }
}
```

##### Target 2: UAP Watchers
```typescript
interface UAPWatchersConfig {
  url: 'https://uapwatchers.com/ufo-sightings-map/',
  method: 'Puppeteer (dynamic loading)',
  frequency: '1 hour',
  waitFor: '.marker-cluster',
  extractData: 'window.__SIGHTING_DATA__', // Falls exposed
  fallback: 'Parse marker data from DOM'
}
```

##### Target 3: Reddit r/UFOs (via Pushshift)
```typescript
interface RedditScraperConfig {
  api: 'https://api.pushshift.io/reddit/search/submission',
  params: {
    subreddit: 'UFOs,aliens,HighStrangeness',
    size: 100,
    sort: 'desc',
    sort_type: 'created_utc',
    fields: 'title,selftext,created_utc,url,author'
  },
  frequency: '15 min',
  filter: {
    keywords: ['sighting', 'witnessed', 'saw', 'observed'],
    minUpvotes: 10
  }
}
```

**Implementation:**
```typescript
// Crawler Service mit BullMQ
import { Queue, Worker } from 'bullmq';
import * as cheerio from 'cheerio';
import puppeteer from 'puppeteer';

class WebCrawlerService {
  private queue: Queue;
  
  constructor() {
    this.queue = new Queue('crawler-jobs', {
      connection: { host: 'localhost', port: 6379 }
    });
  }
  
  async scheduleScrapers() {
    // NUFORC - alle 30min
    await this.queue.add('scrape-nuforc', {}, {
      repeat: { cron: '*/30 * * * *' }
    });
    
    // UAP Watchers - stündlich
    await this.queue.add('scrape-uapwatchers', {}, {
      repeat: { cron: '0 * * * *' }
    });
    
    // Reddit - alle 15min
    await this.queue.add('scrape-reddit', {}, {
      repeat: { cron: '*/15 * * * *' }
    });
  }
  
  async scrapeNUFORC() {
    const html = await fetch('https://nuforc.org/databank/').then(r => r.text());
    const $ = cheerio.load(html);
    const sightings = [];
    
    $('table tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      sightings.push({
        date: $(cells[0]).text().trim(),
        location: `${$(cells[1]).text()}, ${$(cells[2]).text()}, ${$(cells[3]).text()}`,
        shape: $(cells[4]).text().trim(),
        duration: $(cells[5]).text().trim(),
        description: $(cells[6]).text().trim(),
        source_name: 'NUFORC',
        source_url: $(row).find('a').attr('href')
      });
    });
    
    return this.processAndSave(sightings);
  }
  
  async processAndSave(rawData: RawSighting[]) {
    for (const item of rawData) {
      // Geocoding
      const coords = await this.geocode(item.location);
      
      // Hash für Deduplizierung
      const hash = crypto
        .createHash('sha256')
        .update(`${item.date}${item.location}${item.description}`)
        .digest('hex');
      
      // Supabase Upsert
      await supabase.from('sightings').upsert({
        ...item,
        latitude: coords.lat,
        longitude: coords.lng,
        data_hash: hash,
        source_type: 'crawler'
      }, { onConflict: 'data_hash' });
    }
  }
  
  async geocode(location: string) {
    // Check Cache
    const cached = await supabase
      .from('geocode_cache')
      .select('*')
      .eq('location_text', location)
      .single();
    
    if (cached.data) return cached.data;
    
    // Google Maps Geocoding API
    const response = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${process.env.GOOGLE_MAPS_API_KEY}`
    );
    const data = await response.json();
    
    if (data.results[0]) {
      const coords = {
        latitude: data.results[0].geometry.location.lat,
        longitude: data.results[0].geometry.location.lng
      };
      
      // Cache speichern
      await supabase.from('geocode_cache').insert({
        location_text: location,
        ...coords,
        provider: 'google_maps'
      });
      
      return coords;
    }
    
    throw new Error(`Geocoding failed for: ${location}`);
  }
}
```

#### 4.2.2 API Integration Service
**Zweck:** Polling externer APIs

**Primäre APIs (mit dokumentierter API):**

##### API 1: Space-Track.org (Satelliten-Tracking)
```typescript
interface SpaceTrackConfig {
  baseUrl: 'https://www.space-track.org',
  auth: 'Basic Auth',
  endpoints: {
    satcat: '/basicspacedata/query/class/satcat',
    tle: '/basicspacedata/query/class/gp',
    decay: '/basicspacedata/query/class/decay'
  },
  rateLimit: '30 req/min',
  updateFrequency: '6 hours',
  format: 'JSON|XML|CSV'
}
```
**Use Case:** Satellitenidentifikation zur Filterung von Fehlalarmen

##### API 2: CelesTrak (TLE & Orbitdaten)
```typescript
interface CelesTrakConfig {
  baseUrl: 'https://celestrak.org',
  endpoints: {
    satcat: '/satcat/records.php',
    tle: '/NORAD/elements/',
    socrates: '/SOCRATES/'  // Kollisionswarnungen
  },
  rateLimit: 'Unlimited',
  updateFrequency: '1 hour',
  format: 'TLE|JSON|XML'
}
```
**Use Case:** Echtzeit-Satellitenpositionen, Starlink-Tracking

##### API 3: NASA Open Data API
```typescript
interface NASAConfig {
  baseUrl: 'https://api.nasa.gov',
  apiKey: process.env.NASA_API_KEY,
  endpoints: {
    neo: '/neo/rest/v1/feed',          // Near-Earth Objects
    donki: '/DONKI/',                   // Space Weather
    apod: '/planetary/apod',
    fireballs: '/fireballs/api'         // Meteor-Events
  },
  rateLimit: '1000 req/hour (mit Key)',
  updateFrequency: 'Daily',
  format: 'JSON'
}
```
**Use Case:** Meteor-Sichtungen, Weltraum-Anomalien, wissenschaftliche Daten

##### API 4: NASA Fireball Network
```typescript
interface FireballConfig {
  baseUrl: 'https://ssd-api.jpl.nasa.gov/fireball.api',
  auth: 'None',
  params: {
    'date-min': 'YYYY-MM-DD',
    'date-max': 'YYYY-MM-DD',
    'energy-min': 'Number',
    'limit': 'Number'
  },
  rateLimit: 'Unknown',
  updateFrequency: '24 hours',
  format: 'JSON'
}
```
**Use Case:** Feuerball-Events, Meteor-Einträge

##### API 5: OpenSky Network (Flugverkehr)
```typescript
interface OpenSkyConfig {
  baseUrl: 'https://opensky-network.org/api',
  endpoints: {
    states: '/states/all',
    tracks: '/tracks/all',
    flights: '/flights/all'
  },
  auth: 'Optional (Basic für höhere Limits)',
  rateLimit: {
    anonymous: '10 sec interval',
    authenticated: '5 sec interval'
  },
  updateFrequency: '30 seconds',
  format: 'JSON'
}
```
**Use Case:** Flugzeug-Identifikation zur Eliminierung von Fehlmeldungen

**Sekundäre Datenquellen (kein direktes API - Scraping erforderlich):**

##### Data Source 1: NUFORC via Kaggle
```typescript
interface NUFORCData {
  source: 'Kaggle Dataset',
  url: 'https://www.kaggle.com/datasets/NUFORC/ufo-sightings',
  updateMethod: 'Manual CSV Import',
  frequency: 'Weekly',
  records: '80,000+',
  format: 'CSV'
}
```
**Implementation:** 
- Einmalig als Seed-Daten importieren
- Wöchentlicher Check auf Updates
- Transformation: CSV → Supabase

##### Data Source 2: NUFORC Live Scraper
```typescript
interface NUFORCScraperConfig {
  baseUrl: 'https://nuforc.org/databank/',
  scrapeTargets: [
    '/ndxevent.html',  // Neueste Events
    '/ndxshape.html',  // Nach Form
    '/ndxloc.html'     // Nach Location
  ],
  frequency: '30 minutes',
  parser: 'Cheerio',
  selectors: {
    reportTable: 'table',
    rows: 'tr',
    date: 'td:nth-child(1)',
    location: 'td:nth-child(2)',
    shape: 'td:nth-child(3)',
    duration: 'td:nth-child(4)',
    description: 'td:nth-child(5)'
  }
}
```

##### Data Source 3: Enigma Labs (App-Only)
```typescript
interface EnigmaLabsStrategy {
  access: 'No Public API',
  alternative: 'Community data sharing',
  implementation: 'User-submitted reports only',
  fallback: 'Manual periodic review of public map'
}
```

##### Data Source 4: AARO Pentagon Reports
```typescript
interface AAROScraperConfig {
  baseUrl: 'https://www.aaro.mil',
  endpoints: [
    '/UAP-Records/',
    '/UAP-Cases/Official-UAP-Imagery/'
  ],
  frequency: 'Weekly',
  parser: 'Puppeteer (for dynamic content)',
  method: 'PDF scraping + image analysis'
}
```

**API Integration Architecture:**
```typescript
// Service Layer
class APIIntegrationService {
  private apis = [
    new SpaceTrackAPI(),
    new CelesTrakAPI(),
    new NASAFireballAPI(),
    new OpenSkyAPI()
  ];
  
  async pollAll() {
    const results = await Promise.allSettled(
      this.apis.map(api => api.fetchLatest())
    );
    
    for (const result of results) {
      if (result.status === 'fulfilled') {
        await this.processData(result.value);
      } else {
        await this.logError(result.reason);
      }
    }
  }
  
  private async processData(data: RawAPIData) {
    const normalized = this.normalize(data);
    const deduplicated = await this.deduplicate(normalized);
    await this.saveToSupabase(deduplicated);
  }
}
```

**Standard-Flow:**
1. Scheduler (node-cron) triggert API-Calls basierend auf individueller Frequenz
2. Response validieren (Zod Schema per API)
3. Geocoding falls nötig (cached in geocode_cache table)
4. Transformation zu einheitlichem Format
5. Deduplizierung via data_hash
6. Upsert in Supabase

#### 4.2.3 Geocoding Service
**Zweck:** Textuelle Locations → Lat/Long

- **Primary:** Google Maps Geocoding API
- **Fallback:** OpenStreetMap Nominatim (kostenlos)
- **Caching:** Bereits geocodete Orte in Supabase speichern

### 4.3 Datenbank Schema (Supabase)

#### Table: `sightings`
```sql
CREATE TABLE sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Sichtungs-Daten
  sighting_date TIMESTAMP WITH TIME ZONE NOT NULL,
  location_text TEXT,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  
  -- Inhalt
  title VARCHAR(255),
  description TEXT,
  category VARCHAR(50), -- 'ufo', 'meteor', 'satellite', 'anomaly', 'report'
  
  -- Metadaten
  source_name VARCHAR(100) NOT NULL,
  source_url TEXT,
  source_type VARCHAR(50), -- 'crawler', 'api', 'manual'
  data_hash VARCHAR(64) UNIQUE, -- SHA-256 für Deduplizierung
  
  -- Indexes
  CONSTRAINT valid_coordinates CHECK (
    latitude BETWEEN -90 AND 90 AND 
    longitude BETWEEN -180 AND 180
  )
);

-- Indexes für Performance
CREATE INDEX idx_sighting_date ON sightings(sighting_date DESC);
CREATE INDEX idx_sighting_location ON sightings USING GIST (
  ll_to_earth(latitude, longitude)
);
CREATE INDEX idx_category ON sightings(category);
CREATE INDEX idx_created_at ON sightings(created_at DESC);
```

#### Table: `crawler_logs`
```sql
CREATE TABLE crawler_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  source_name VARCHAR(100),
  status VARCHAR(20), -- 'success', 'error', 'partial'
  items_found INTEGER,
  items_added INTEGER,
  error_message TEXT,
  execution_time_ms INTEGER
);
```

#### Table: `geocode_cache`
```sql
CREATE TABLE geocode_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_text TEXT UNIQUE NOT NULL,
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  provider VARCHAR(50),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### 4.4 API Endpoints (Backend)

#### GET `/api/sightings`
**Query Params:**
- `lat` (required): User latitude
- `lng` (required): User longitude
- `radius` (optional): Radius in km (default: 500)
- `since` (optional): ISO timestamp (default: 24h)
- `category` (optional): Filter by category

**Response:**
```json
{
  "data": [
    {
      "id": "uuid",
      "date": "2025-10-08T14:30:00Z",
      "location": {
        "lat": 47.3769,
        "lng": 8.5417,
        "text": "Zürich, Switzerland"
      },
      "title": "Bright object moving erratically",
      "description": "...",
      "category": "ufo",
      "source": {
        "name": "NUFORC",
        "url": "https://..."
      },
      "distanceKm": 5.2
    }
  ],
  "meta": {
    "total": 42,
    "radius": 500,
    "center": { "lat": 47.3769, "lng": 8.5417 }
  }
}
```

#### GET `/api/stats`
**Response:**
```json
{
  "total_sightings": 15420,
  "last_24h": 23,
  "last_7d": 156,
  "categories": {
    "ufo": 12000,
    "meteor": 2000,
    "satellite": 800,
    "anomaly": 620
  },
  "last_crawler_run": "2025-10-08T15:45:00Z"
}
```

#### GET `/api/health`
**Response:**
```json
{
  "status": "ok",
  "services": {
    "database": "ok",
    "crawler": "ok",
    "api_integrations": "ok"
  },
  "uptime": 99.8
}
```

---

## 5. Nicht-funktionale Anforderungen

### 5.1 Performance
- **Frontend:** Lighthouse Score > 90
- **Map Rendering:** < 1s für 1000 Marker (mit Clustering)
- **API Response Time:** < 500ms (p95)
- **Database Queries:** < 100ms (mit PostGIS Indexes)

### 5.2 Skalierbarkeit
- Unterstützung für 100k+ Sightings in DB
- Horizontal scaling für Crawler (mehrere Worker)
- CDN für statische Assets

### 5.3 Security
- **API:** Rate Limiting (100 req/min per IP)
- **CORS:** Nur von eigener Domain
- **Input Validation:** Alle User-Inputs sanitizen
- **Secrets:** Supabase Vault für API Keys
- **No PII:** Keine persönlichen Daten speichern

### 5.4 Monitoring
- **Error Tracking:** Sentry Integration
- **Logs:** Strukturiertes Logging (JSON)
- **Alerts:** Bei Crawler-Failures oder API-Errors
- **Uptime:** UptimeRobot oder Better Uptime
- **Analytics:** Plausible Analytics (privacy-friendly)

---

## 6. Projektstruktur für Claude Code

```
ufo-tracker/
├── apps/
│   ├── web/                          # Frontend (React + Vite)
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── Map/
│   │   │   │   │   ├── SightingsMap.tsx
│   │   │   │   │   ├── MapMarker.tsx
│   │   │   │   │   └── MapControls.tsx
│   │   │   │   ├── UI/
│   │   │   │   │   ├── Button.tsx
│   │   │   │   │   ├── LoadingSpinner.tsx
│   │   │   │   │   └── SightingCard.tsx
│   │   │   │   └── Filters/
│   │   │   │       ├── DateRangeFilter.tsx
│   │   │   │       └── CategoryFilter.tsx
│   │   │   ├── hooks/
│   │   │   │   ├── useSightings.ts
│   │   │   │   ├── useGeolocation.ts
│   │   │   │   └── useSupabaseRealtime.ts
│   │   │   ├── lib/
│   │   │   │   ├── supabase.ts
│   │   │   │   ├── maps.ts
│   │   │   │   └── utils.ts
│   │   │   ├── types/
│   │   │   │   └── sightings.ts
│   │   │   ├── App.tsx
│   │   │   └── main.tsx
│   │   ├── public/
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── vite.config.ts
│   │   └── tailwind.config.js
│   │
│   └── api/                          # Backend (Node.js)
│       ├── src/
│       │   ├── routes/
│       │   │   ├── sightings.ts
│       │   │   ├── stats.ts
│       │   │   └── health.ts
│       │   ├── services/
│       │   │   ├── crawler/
│       │   │   │   ├── NUFORCScraper.ts
│       │   │   │   ├── UAPWatchersScraper.ts
│       │   │   │   ├── RedditScraper.ts
│       │   │   │   └── BaseScraper.ts
│       │   │   ├── api-integrations/
│       │   │   │   ├── SpaceTrackAPI.ts
│       │   │   │   ├── CelesTrakAPI.ts
│       │   │   │   ├── NASAFireballAPI.ts
│       │   │   │   ├── OpenSkyAPI.ts
│       │   │   │   └── BaseAPIClient.ts
│       │   │   ├── geocoding/
│       │   │   │   └── GeocodingService.ts
│       │   │   └── data-processing/
│       │   │       ├── Normalizer.ts
│       │   │       ├── Deduplicator.ts
│       │   │       └── Validator.ts
│       │   ├── workers/
│       │   │   ├── crawler.worker.ts
│       │   │   └── api-poller.worker.ts
│       │   ├── db/
│       │   │   ├── schema.sql
│       │   │   └── migrations/
│       │   ├── lib/
│       │   │   ├── supabase.ts
│       │   │   ├── logger.ts
│       │   │   └── queue.ts
│       │   ├── types/
│       │   │   └── index.ts
│       │   └── index.ts
│       ├── package.json
│       └── tsconfig.json
│
├── packages/                         # Shared packages
│   ├── types/
│   │   └── src/
│   │       └── index.ts
│   ├── config/
│   │   └── src/
│   │       └── env.ts
│   └── utils/
│       └── src/
│           └── index.ts
│
├── supabase/                         # Supabase Config
│   ├── migrations/
│   │   ├── 20251008_initial_schema.sql
│   │   ├── 20251008_indexes.sql
│   │   └── 20251008_rls_policies.sql
│   ├── seed.sql
│   └── config.toml
│
├── scripts/
│   ├── import-kaggle-data.ts        # Einmaliger NUFORC Import
│   ├── setup-apis.ts                # API Keys validieren
│   └── health-check.ts
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── deploy-frontend.yml
│       └── deploy-backend.yml
│
├── docker/
│   ├── Dockerfile.api
│   └── docker-compose.yml
│
├── .env.example
├── .gitignore
├── turbo.json                        # Turborepo config
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

---

## 7. Environment Variables

```bash
# .env.example

# ============================================
# Supabase Configuration
# ============================================
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# ============================================
# Google Maps API
# ============================================
VITE_GOOGLE_MAPS_API_KEY=AIzaSyD...
# Geocoding API für Backend
GOOGLE_MAPS_API_KEY=AIzaSyD...

# ============================================
# NASA APIs
# ============================================
NASA_API_KEY=DEMO_KEY
# Hol dir einen echten Key: https://api.nasa.gov/

# ============================================
# Space-Track.org
# ============================================
SPACETRACK_USERNAME=your-email@example.com
SPACETRACK_PASSWORD=your-password
# Registrierung: https://www.space-track.org/auth/createAccount

# ============================================
# OpenSky Network (Optional - für höhere Limits)
# ============================================
OPENSKY_USERNAME=optional-username
OPENSKY_PASSWORD=optional-password

# ============================================
# Redis (für BullMQ - Background Jobs)
# ============================================
REDIS_URL=redis://localhost:6379
# Für Production: Redis Cloud oder Upstash

# ============================================
# Monitoring
# ============================================
SENTRY_DSN=https://...@sentry.io/...
SENTRY_ORG=your-org
SENTRY_PROJECT=ufo-tracker

# ============================================
# Deployment
# ============================================
NODE_ENV=development
PORT=3000
API_URL=http://localhost:3000
FRONTEND_URL=http://localhost:5173

# ============================================
# Rate Limiting & Security
# ============================================
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=100
CORS_ORIGIN=http://localhost:5173

# ============================================
# Crawler Configuration
# ============================================
CRAWLER_USER_AGENT=UFO-Tracker-Bot/1.0 (Research; +https://yoursite.com)
CRAWLER_TIMEOUT_MS=30000
CRAWLER_RETRY_ATTEMPTS=3
```

---

## 8. Deployment-Strategie

### 8.1 Frontend Deployment (Vercel)

```yaml
# vercel.json
{
  "buildCommand": "pnpm build",
  "outputDirectory": "dist",
  "framework": "vite",
  "env": {
    "VITE_SUPABASE_URL": "@supabase-url",
    "VITE_SUPABASE_ANON_KEY": "@supabase-anon-key",
    "VITE_GOOGLE_MAPS_API_KEY": "@google-maps-key"
  }
}
```

**Setup:**
```bash
# Install Vercel CLI
pnpm add -g vercel

# Deploy
cd apps/web
vercel --prod
```

### 8.2 Backend Deployment (Railway / Fly.io)

#### Railway:
```toml
# railway.toml
[build]
builder = "nixpacks"
buildCommand = "pnpm install && pnpm build"

[deploy]
startCommand = "pnpm start"
healthcheckPath = "/api/health"
healthcheckTimeout = 30
restartPolicyType = "on-failure"
```

#### Fly.io:
```toml
# fly.toml
app = "ufo-tracker-api"

[build]
  builder = "paketobuildpacks/builder:base"

[env]
  PORT = "8080"

[http_service]
  internal_port = 8080
  force_https = true
  auto_stop_machines = true
  auto_start_machines = true
  min_machines_running = 1

[[services]]
  protocol = "tcp"
  internal_port = 8080
  
  [[services.ports]]
    port = 80
    handlers = ["http"]
  
  [[services.ports]]
    port = 443
    handlers = ["tls", "http"]
```

### 8.3 Database (Supabase)

**Initial Setup:**
```bash
# Install Supabase CLI
pnpm add -g supabase

# Login
supabase login

# Init project
supabase init

# Link zu existierendem Projekt
supabase link --project-ref your-project-id

# Apply migrations
supabase db push
```

**Database Migrations:**
```sql
-- supabase/migrations/20251008_initial_schema.sql
-- (Schema bereits oben definiert)

-- supabase/migrations/20251008_rls_policies.sql
-- Row Level Security
ALTER TABLE sightings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sightings sind öffentlich lesbar"
ON sightings FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Nur Service Role kann schreiben"
ON sightings FOR INSERT
TO service_role
WITH CHECK (true);
```

### 8.4 Background Jobs (Redis + BullMQ)

**Option 1: Upstash Redis (Serverless)**
```typescript
// lib/queue.ts
import { Queue } from 'bullmq';

const connection = {
  host: process.env.UPSTASH_REDIS_REST_URL,
  port: 6379,
  password: process.env.UPSTASH_REDIS_REST_TOKEN,
  tls: {}
};

export const crawlerQueue = new Queue('crawler', { connection });
export const apiPollerQueue = new Queue('api-poller', { connection });
```

**Option 2: Supabase Edge Functions (Cron)**
```typescript
// supabase/functions/crawler-cron/index.ts
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

serve(async (req) => {
  // Trigger crawler
  const crawler = new NUFORCScraper();
  await crawler.scrape();
  
  return new Response(JSON.stringify({ status: 'ok' }), {
    headers: { 'Content-Type': 'application/json' }
  });
});
```

**Cron Setup in Supabase:**
```sql
SELECT cron.schedule(
  'crawler-nuforc',
  '*/30 * * * *',  -- Alle 30 Minuten
  $
  SELECT net.http_post(
    url:='https://your-project.supabase.co/functions/v1/crawler-cron',
    headers:='{"Authorization": "Bearer YOUR_ANON_KEY"}'::jsonb
  );
  $
);
```

---

## 9. Phase-basierte Implementierung

### Phase 1: MVP (Woche 1-2) ⚡
**Ziel:** Funktionierendes Minimum mit statischen Daten

**Tasks:**
- [ ] Supabase-Projekt aufsetzen
- [ ] Frontend-Setup (React + Vite + TailwindCSS)
- [ ] Google Maps Integration
- [ ] Kaggle NUFORC Dataset importieren (80k Einträge)
- [ ] Basic API: GET /api/sightings
- [ ] Map-Visualisierung mit Markern
- [ ] "Aktuelle Sichtungen" Button (letzte 24h)
- [ ] User-Geolocation
- [ ] Deployment (Vercel + Railway)

**Deliverables:**
- Funktionierende Website
- Karte mit statischen NUFORC-Daten
- Filter nach Zeitraum

### Phase 2: Live Data Integration (Woche 3-4) 🔄
**Ziel:** Echtzeit-Daten aus APIs

**Tasks:**
- [ ] NASA Fireball API Integration
- [ ] CelesTrak API für Satelliten
- [ ] Space-Track.org Setup
- [ ] OpenSky Network für Flugverkehr
- [ ] API-Poller Service (BullMQ oder Supabase Cron)
- [ ] Geocoding Service mit Caching
- [ ] Deduplizierung implementieren
- [ ] Realtime-Updates via Supabase Subscriptions

**Deliverables:**
- Live API-Daten alle 15-60 Min
- Meteor-Events auf Karte
- Satelliten-Filterung

### Phase 3: Web Crawler (Woche 5-6) 🕷️
**Ziel:** Automatisches Scraping

**Tasks:**
- [ ] NUFORC Live-Scraper (Cheerio)
- [ ] UAP Watchers Scraper (Puppeteer)
- [ ] Reddit r/UFOs via Pushshift
- [ ] Crawler Queue System (BullMQ)
- [ ] Error Handling & Retry Logic
- [ ] Rate Limiting pro Source
- [ ] Scraper Health Monitoring
- [ ] Crawler Logs Dashboard

**Deliverables:**
- 3+ aktive Crawler
- Neue Sichtungen alle 15-30 Min
- Admin-Dashboard für Crawler-Status

### Phase 4: Polish & Optimization (Woche 7-8) ✨
**Ziel:** Performance & UX verbessern

**Tasks:**
- [ ] Map Clustering optimieren
- [ ] Lazy Loading für große Datasets
- [ ] Progressive Web App (PWA)
- [ ] Offline-Modus
- [ ] Dark/Light Mode Toggle
- [ ] Advanced Filters (Kategorie, Form, Entfernung)
- [ ] Sichtungs-Detail-View
- [ ] Share-Funktionalität
- [ ] SEO Optimization
- [ ] Analytics Integration

**Deliverables:**
- Lighthouse Score 90+
- < 2s Page Load
- Mobile-optimiert

### Phase 5: Community Features (Optional - Woche 9+) 👥
**Ziel:** User-Generated Content

**Tasks:**
- [ ] User-Authentifizierung (Supabase Auth)
- [ ] Sichtung einreichen (mit Medien)
- [ ] Upvote/Downvote System
- [ ] Kommentare
- [ ] Moderations-Queue
- [ ] Report-Spam-Funktion
- [ ] Email-Notifications bei Sichtungen in Nähe

---

## 10. Testing-Strategie

### 10.1 Unit Tests
```typescript
// Example: Geocoding Service Test
import { describe, it, expect, vi } from 'vitest';
import { GeocodingService } from './GeocodingService';

describe('GeocodingService', () => {
  it('sollte Location zu Koordinaten umwandeln', async () => {
    const service = new GeocodingService();
    const result = await service.geocode('Zürich, Switzerland');
    
    expect(result.latitude).toBeCloseTo(47.3769, 2);
    expect(result.longitude).toBeCloseTo(8.5417, 2);
  });
  
  it('sollte gecachte Ergebnisse verwenden', async () => {
    const service = new GeocodingService();
    const spy = vi.spyOn(service, 'fetchFromAPI');
    
    await service.geocode('Berlin, Germany');
    await service.geocode('Berlin, Germany');
    
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
```

### 10.2 Integration Tests
```typescript
// Example: API Endpoint Test
import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import { app } from '../index';

describe('GET /api/sightings', () => {
  it('sollte Sichtungen in Radius zurückgeben', async () => {
    const response = await supertest(app)
      .get('/api/sightings')
      .query({ lat: 47.3769, lng: 8.5417, radius: 50 });
    
    expect(response.status).toBe(200);
    expect(response.body.data).toBeInstanceOf(Array);
    expect(response.body.meta.total).toBeGreaterThan(0);
  });
});
```

### 10.3 E2E Tests (Playwright)
```typescript
// e2e/map.spec.ts
import { test, expect } from '@playwright/test';

test('sollte Karte mit Markern anzeigen', async ({ page }) => {
  await page.goto('http://localhost:5173');
  
  // Warte auf Map Load
  await page.waitForSelector('.google-map');
  
  // Klick auf "Aktuelle Sichtungen"
  await page.click('button:has-text("Aktuelle Sichtungen")');
  
  // Verifiziere Marker
  const markers = await page.locator('.map-marker').count();
  expect(markers).toBeGreaterThan(0);
});
```

---

## 11. API Rate Limits & Quotas

| Service | Free Tier | Limit | Notes |
|---------|-----------|-------|-------|
| **Google Maps API** | $200/Monat | ~28k Map Loads | Kreditkarte erforderlich |
| **Google Geocoding** | $200/Monat | ~40k Requests | Teil des $200 Guthabens |
| **NASA API** | Unbegrenzt | 1000/h | DEMO_KEY: 30/h |
| **Space-Track** | Kostenlos | 30/min | Login erforderlich |
| **CelesTrak** | Kostenlos | Unbegrenzt | Fair Use |
| **OpenSky (anon)** | Kostenlos | 1 Req/10s | Login: 1/5s |
| **Supabase** | 500MB DB | 2GB Bandwidth | Upgrade: $25/Mo |

**Monitoring:**
- Implementiere Quota-Tracking
- Alerts bei 80% Limit
- Graceful Degradation (z.B. OpenStreetMap Fallback für Geocoding)

---

## 12. Best Practices & Coding Standards

### 12.1 Code Style
- **TypeScript:** Strict mode aktiviert
- **Linting:** ESLint + Prettier
- **Git Hooks:** Husky + lint-staged
- **Commit Messages:** Conventional Commits

```json
// .eslintrc.json
{
  "extends": [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
    "plugin:react/recommended",
    "plugin:react-hooks/recommended"
  ],
  "rules": {
    "no-console": "warn",
    "@typescript-eslint/no-unused-vars": "error",
    "react/react-in-jsx-scope": "off"
  }
}
```

### 12.2 Fehlerbehandlung
```typescript
// Standardisiertes Error Handling
class AppError extends Error {
  constructor(
    public statusCode: number,
    public message: string,
    public isOperational = true
  ) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

// Usage
throw new AppError(404, 'Sighting not found');
```

### 12.3 Logging
```typescript
// Strukturiertes Logging mit Winston
import winston from 'winston';

export const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' })
  ]
});

// Usage
logger.info('Crawler started', { source: 'NUFORC' });
logger.error('Geocoding failed', { location: 'Unknown City', error });
```

### 12.4 Security Checklist
- [ ] Environment Variables nie im Code
- [ ] SQL Injection Prevention (Supabase nutzt Prepared Statements)
- [ ] XSS Prevention (DOMPurify für user-generated content)
- [ ] CORS richtig konfiguriert
- [ ] Rate Limiting auf allen Endpoints
- [ ] Helmet.js für HTTP Headers
- [ ] Input Validation (Zod schemas)
- [ ] Secrets in Supabase Vault
- [ ] HTTPS only (force_https in Vercel/Railway)

```typescript
// Input Validation mit Zod
import { z } from 'zod';

const SightingsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(1).max(1000).optional().default(500),
  since: z.string().datetime().optional()
});

// Usage in route
app.get('/api/sightings', async (req, res) => {
  const params = SightingsQuerySchema.parse(req.query);
  // ... safe to use params
});
```

---

## 13. Performance Optimizations

### 13.1 Database Indexing
```sql
-- PostGIS für geografische Queries
CREATE EXTENSION IF NOT EXISTS postgis;

-- Spatial Index
CREATE INDEX idx_sightings_location 
ON sightings 
USING GIST (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326));

-- Query Optimization
EXPLAIN ANALYZE
SELECT *
FROM sightings
WHERE ST_DWithin(
  ST_SetSRID(ST_MakePoint(longitude, latitude), 4326),
  ST_SetSRID(ST_MakePoint(8.5417, 47.3769), 4326),
  50000  -- 50km in meters
)
AND sighting_date > NOW() - INTERVAL '24 hours'
ORDER BY sighting_date DESC;
```

### 13.2 Frontend Caching
```typescript
// React Query Setup
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 Minuten
      cacheTime: 10 * 60 * 1000, // 10 Minuten
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
});

// Hook mit Caching
export function useSightings(params: SightingsParams) {
  return useQuery({
    queryKey: ['sightings', params],
    queryFn: () => fetchSightings(params),
    staleTime: 2 * 60 * 1000 // 2 Minuten
  });
}
```

### 13.3 Map Clustering
```typescript
// Google Maps Marker Clusterer
import { MarkerClusterer } from '@googlemaps/markerclusterer';

const clusterer = new MarkerClusterer({
  map,
  markers,
  algorithm: new SuperClusterAlgorithm({ radius: 100 }),
  renderer: {
    render: ({ count, position }) => 
      new google.maps.Marker({
        position,
        label: { text: String(count), color: 'white' },
        icon: {
          url: '/cluster-icon.svg',
          scaledSize: new google.maps.Size(50, 50)
        }
      })
  }
});
```

---

## 14. Monitoring & Observability

### 14.1 Sentry Setup
```typescript
// Frontend
import * as Sentry from '@sentry/react';

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
  integrations: [
    new Sentry.BrowserTracing(),
    new Sentry.Replay()
  ],
  tracesSampleRate: 1.0,
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0
});

// Backend
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0
});
```

### 14.2 Health Checks
```typescript
// Comprehensive Health Check
app.get('/api/health', async (req, res) => {
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {}
  };
  
  // Database Check
  try {
    const { error } = await supabase
      .from('sightings')
      .select('id')
      .limit(1);
    health.services.database = error ? 'error' : 'ok';
  } catch {
    health.services.database = 'error';
    health.status = 'degraded';
  }
  
  // Redis Check
  try {
    await redis.ping();
    health.services.redis = 'ok';
  } catch {
    health.services.redis = 'error';
    health.status = 'degraded';
  }
  
  res.status(health.status === 'ok' ? 200 : 503).json(health);
});
```

### 14.3 Metrics Dashboard
```typescript
// Prometheus Metrics (optional)
import { register, Counter, Histogram } from 'prom-client';

const httpRequestDuration = new Histogram({
  name: 'http_request_duration_ms',
  help: 'Duration of HTTP requests in ms',
  labelNames: ['method', 'route', 'status_code']
});

const crawlerSuccessCounter = new Counter({
  name: 'crawler_success_total',
  help: 'Total successful crawler runs',
  labelNames: ['source']
});

// Endpoint
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});
```

---

## 15. Dokumentation für Entwickler

### 15.1 README.md Template
```markdown
# 🛸 UFO Tracker - Space Anomaly Visualization Platform

Real-time UFO sighting aggregation and visualization on an interactive map.

## Quick Start

\`\`\`bash
# Clone
git clone https://github.com/yourusername/ufo-tracker.git
cd ufo-tracker

# Install
pnpm install

# Setup Environment
cp .env.example .env
# Edit .env mit deinen API Keys

# Database Setup
supabase link --project-ref your-project-id
supabase db push

# Import Seed Data
pnpm run seed

# Start Development
pnpm dev
\`\`\`

Frontend: http://localhost:5173  
Backend: http://localhost:3000

## Architecture

- **Frontend**: React + Vite + TailwindCSS + Google Maps
- **Backend**: Node.js + Express + BullMQ
- **Database**: Supabase (PostgreSQL + PostGIS)
- **Deployment**: Vercel (Frontend) + Railway (Backend)

## API Documentation

See [API.md](./docs/API.md)

## Contributing

1. Fork the repo
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## License

MIT
\`\`\`

### 15.2 API Documentation
Nutze Swagger/OpenAPI für automatische API-Docs:

```typescript
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'UFO Tracker API',
      version: '1.0.0',
      description: 'API for UFO sighting data'
    },
    servers: [
      { url: 'http://localhost:3000', description: 'Development' },
      { url: 'https://api.ufo-tracker.com', description: 'Production' }
    ]
  },
  apis: ['./src/routes/*.ts']
};

const specs = swaggerJsdoc(options);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));
```

---

## 16. Kosten-Kalkulation (Monatlich)

| Service | Free Tier | Erwartete Kosten | Notes |
|---------|-----------|------------------|-------|
| **Vercel** | Unlimited | $0 | Hobby Plan ausreichend |
| **Railway** | $5 Guthaben | $10-20 | Small Instance |
| **Supabase** | 500MB DB | $0-25 | Bei > 500MB: $25 |
| **Google Maps** | $200 Kredit | $0-50 | ~100k Map Loads/Mo |
| **Upstash Redis** | 10k Requests | $0 | Free Tier OK |
| **Sentry** | 5k Events | $0 | Developer Plan |
| **Domain** | - | $12/Jahr | .com Domain |

**Total: $10-95/Monat** (abhängig von Traffic)

**Skalierungs-Trigger:**
- > 100k Seitenaufrufe/Monat → Upgrade Supabase
- > 1M API Requests/Monat → Dedicated Redis
- > 500k Geocoding Requests → Implement aggressive Caching

---

## 17. Success Metrics (KPIs)

### 17.1 Technical KPIs
- **Uptime:** > 99.5%
- **API Response Time (p95):** < 500ms
- **Map Load Time:** < 2s
- **Crawler Success Rate:** > 95%
- **Data Freshness:** < 30 Min Verzögerung

### 17.2 Product KPIs
- **Daily Active Users (DAU):** Tracking
- **Sightings pro Tag:** > 10 neue Einträge
- **Datenbank-Wachstum:** +100-500 Sightings/Woche
- **User Engagement:** Avg. Session > 3 Min

### 17.3 Monitoring Dashboard
```typescript
// Dashboard Query für Supabase
SELECT 
  COUNT(*) as total_sightings,
  COUNT(CASE WHEN created_at > NOW() - INTERVAL '24 hours' THEN 1 END) as last_24h,
  COUNT(CASE WHEN created_at > NOW() - INTERVAL '7 days' THEN 1 END) as last_7d,
  COUNT(DISTINCT source_name) as active_sources,
  AVG(EXTRACT(EPOCH FROM (NOW() - sighting_date))/3600) as avg_age_hours
FROM sightings;
```

---

## 18. Risiken & Mitigation

| Risiko | Wahrscheinlichkeit | Impact | Mitigation |
|--------|-------------------|--------|------------|
| **API Rate Limits** | Hoch | Mittel | Caching, Fallbacks, Staggered Polling |
| **Scraper Blocking** | Mittel | Hoch | User-Agent Rotation, Respectful Crawling, Proxies |
| **Geocoding Kosten** | Mittel | Mittel | Aggressive Caching, OSM Fallback |
| **Spam/Fake Sightings** | Hoch | Niedrig | Moderation Queue, Community Voting |
| **Database Overflow** | Niedrig | Hoch | Partitioning, Archivierung alter Daten |
| **GDPR Compliance** | Niedrig | Hoch | Keine PII speichern, Privacy Policy |

---

## 19. Nächste Schritte für Claude Code

### Setup-Reihenfolge:
1. **Supabase-Projekt erstellen**
   ```bash
   npx supabase init
   npx supabase start
   ```

2. **Repository aufsetzen**
   ```bash
   pnpm dlx create-turbo@latest ufo-tracker
   cd ufo-tracker
   ```

3. **Frontend bootstrappen**
   ```bash
   cd apps/web
   pnpm create vite@latest . --template react-ts
   pnpm add @supabase/supabase-js @googlemaps/js-api-loader
   pnpm add -D tailwindcss postcss autoprefixer
   ```

4. **Backend bootstrappen**
   ```bash
   cd apps/api
   pnpm init
   pnpm add express @supabase/supabase-js bullmq ioredis
   pnpm add -D @types/express typescript tsx
   ```

5. **Erste Daten importieren**
   ```bash
   # Download Kaggle NUFORC Dataset
   # Script: scripts/import-kaggle-data.ts
   npx tsx scripts/import-kaggle-data.ts
   ```

### Claude Code Prompts:
```
1. "Setup Supabase schema mit PostGIS extension für geografische Queries"
2. "Erstelle React Component für Google Maps mit Marker-Clustering"
3. "Implementiere NUFORC Web-Scraper mit Cheerio und Error Handling"
4. "Setup BullMQ Worker für API-Polling von NASA Fireball API"
5. "Erstelle Geocoding Service mit Google Maps API und Supabase Caching"
```

---

## 20. Referenzen & Ressourcen

### Dokumentation:
- [Supabase Docs](https://supabase.com/docs)
- [Google Maps JavaScript API](https://developers.google.com/maps/documentation/javascript)
- [BullMQ Guide](https://docs.bullmq.io/)
- [PostGIS Documentation](https://postgis.net/docs/)

### Community:
- [r/UFOs](https://reddit.com/r/UFOs)
- [UFO Researcher Forums](https://www.ats.io/forums/aliens-ufos.47/)

### Inspiration:
- [NUFORC Database](https://nuforc.org/databank/)
- [Enigma Labs App](https://enigmalabs.io)
- [Flight Radar 24](https://www.flightradar24.com/) (für UI-Inspiration)

---

**Dokument-Version:** 1.0  
**Letztes Update:** 08.10.2025  
**Erstellt für:** Claude Code & Build Automation  
**Kontakt:** [dein-contact]

*Ready to hunt some UFOs! 🛸*