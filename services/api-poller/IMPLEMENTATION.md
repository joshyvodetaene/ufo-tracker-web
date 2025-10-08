# API Poller Service - Vollständige Implementierung

Der API Poller Service fragt regelmäßig externe APIs ab und speichert neue Daten in der Datenbank.

## Verzeichnisstruktur

```
services/api-poller/
├── src/
│   ├── index.ts
│   ├── config.ts
│   ├── logger.ts
│   ├── supabase.ts
│   └── pollers/
│       ├── nasa-poller.ts
│       ├── spacetrack-poller.ts
│       ├── celestrak-poller.ts
│       └── opensky-poller.ts
├── package.json
├── tsconfig.json
├── Dockerfile
└── .env.example
```

## Dateien

### src/index.ts
```typescript
import cron from 'node-cron';
import { logger } from './logger';
import { pollNASAFireballs } from './pollers/nasa-poller';
import { pollSpaceTrack } from './pollers/spacetrack-poller';
import { pollCelesTrak } from './pollers/celestrak-poller';
import { pollOpenSky } from './pollers/opensky-poller';
import { config } from './config';
import express from 'express';

async function runAllPollers() {
  logger.info('Starting API polling cycle...');
  
  const results = await Promise.allSettled([
    pollNASAFireballs(),
    pollCelesTrak()
  ]);

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      logger.info(`Poller ${index} completed successfully`);
    } else {
      logger.error(`Poller ${index} failed:`, result.reason);
    }
  });
}

// NASA Fireball - Every hour
cron.schedule('0 * * * *', async () => {
  logger.info('Running NASA Fireball poller...');
  await pollNASAFireballs();
});

// CelesTrak - Every 3 hours
cron.schedule('0 */3 * * *', async () => {
  logger.info('Running CelesTrak poller...');
  await pollCelesTrak();
});

// Space-Track - Every 6 hours (needs auth)
cron.schedule('0 */6 * * *', async () => {
  logger.info('Running Space-Track poller...');
  await pollSpaceTrack();
});

// OpenSky - Every 15 minutes
cron.schedule('*/15 * * * *', async () => {
  logger.info('Running OpenSky poller...');
  await pollOpenSky();
});

// Health check server
const app = express();
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    uptime: process.uptime()
  });
});

app.listen(3002, () => {
  logger.info('API Poller service started on port 3002');
});

// Run once on startup
runAllPollers();
```

### src/config.ts
```typescript
import dotenv from 'dotenv';
dotenv.config();

export const config = {
  supabase: {
    url: process.env.SUPABASE_URL!,
    serviceKey: process.env.SUPABASE_SERVICE_KEY!
  },
  nasa: {
    apiKey: process.env.NASA_API_KEY || 'DEMO_KEY'
  },
  spaceTrack: {
    username: process.env.SPACETRACK_USERNAME!,
    password: process.env.SPACETRACK_PASSWORD!
  },
  openSky: {
    username: process.env.OPENSKY_USERNAME,
    password: process.env.OPENSKY_PASSWORD
  }
};
```

### src/logger.ts
```typescript
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname'
    }
  }
});
```

### src/supabase.ts
```typescript
import { createClient } from '@supabase/supabase-js';
import { config } from './config';

export const supabase = createClient(
  config.supabase.url,
  config.supabase.serviceKey
);

export async function logPoll(
  apiName: string,
  success: boolean,
  itemsFetched: number = 0,
  errorMessage?: string
) {
  await supabase.from('api_polls').insert({
    api_name: apiName,
    success,
    items_fetched: itemsFetched,
    error_message: errorMessage
  });
}
```

### src/pollers/nasa-poller.ts
```typescript
import axios from 'axios';
import { supabase, logPoll } from '../supabase';
import { logger } from '../logger';
import { config } from '../config';

export async function pollNASAFireballs(): Promise<number> {
  try {
    const today = new Date();
    const lastWeek = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);

    const startDate = lastWeek.toISOString().split('T')[0];
    const endDate = today.toISOString().split('T')[0];

    const response = await axios.get(
      `https://ssd-api.jpl.nasa.gov/fireball.api`,
      {
        params: {
          'date-min': startDate,
          'date-max': endDate,
          'req-loc': true
        }
      }
    );

    if (!response.data.data || response.data.data.length === 0) {
      logger.info('No new fireballs found');
      await logPoll('nasa_fireball', true, 0);
      return 0;
    }

    const fireballs = response.data.data.map((entry: any[]) => ({
      source: 'nasa_fireball',
      source_url: 'https://cneos.jpl.nasa.gov/fireballs/',
      source_id: `fireball_${entry[0]}`,
      raw_data: {
        datetime: entry[0],
        energy: entry[1],
        lat: entry[3],
        lng: entry[4],
        altitude: entry[5],
        velocity: entry[6]
      }
    }));

    const { data, error } = await supabase
      .from('raw_sightings')
      .insert(fireballs)
      .select();

    if (error) throw error;

    await logPoll('nasa_fireball', true, fireballs.length);
    logger.info(`Inserted ${fireballs.length} NASA fireballs`);
    
    return fireballs.length;
  } catch (error: any) {
    logger.error('NASA polling failed:', error);
    await logPoll('nasa_fireball', false, 0, error.message);
    return 0;
  }
}
```

### src/pollers/celestrak-poller.ts
```typescript
import axios from 'axios';
import { supabase, logPoll } from '../supabase';
import { logger } from '../logger';

export async function pollCelesTrak(): Promise<number> {
  try {
    // Get Starlink satellites (often mistaken for UFOs)
    const response = await axios.get(
      'https://celestrak.org/NORAD/elements/gp.php',
      {
        params: {
          GROUP: 'starlink',
          FORMAT: 'json'
        }
      }
    );

    if (!response.data || response.data.length === 0) {
      logger.info('No CelesTrak data found');
      await logPoll('celestrak', true, 0);
      return 0;
    }

    // Store satellite positions for cross-referencing with sightings
    const satellites = response.data.slice(0, 100).map((sat: any) => ({
      source: 'celestrak_starlink',
      source_url: 'https://celestrak.org/',
      source_id: `sat_${sat.OBJECT_ID}`,
      raw_data: {
        name: sat.OBJECT_NAME,
        norad_id: sat.NORAD_CAT_ID,
        epoch: sat.EPOCH,
        mean_motion: sat.MEAN_MOTION,
        eccentricity: sat.ECCENTRICITY,
        inclination: sat.INCLINATION,
        ra_of_asc_node: sat.RA_OF_ASC_NODE,
        arg_of_pericenter: sat.ARG_OF_PERICENTER,
        mean_anomaly: sat.MEAN_ANOMALY
      }
    }));

    const { error } = await supabase
      .from('raw_sightings')
      .insert(satellites);

    if (error) throw error;

    await logPoll('celestrak', true, satellites.length);
    logger.info(`Stored ${satellites.length} CelesTrak satellite positions`);
    
    return satellites.length;
  } catch (error: any) {
    logger.error('CelesTrak polling failed:', error);
    await logPoll('celestrak', false, 0, error.message);
    return 0;
  }
}
```

### src/pollers/spacetrack-poller.ts
```typescript
import axios from 'axios';
import { supabase, logPoll } from '../supabase';
import { logger } from '../logger';
import { config } from '../config';

export async function pollSpaceTrack(): Promise<number> {
  try {
    // Login to Space-Track
    const loginResponse = await axios.post(
      'https://www.space-track.org/ajaxauth/login',
      new URLSearchParams({
        identity: config.spaceTrack.username,
        password: config.spaceTrack.password
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    const cookies = loginResponse.headers['set-cookie'];
    if (!cookies) throw new Error('Login failed');

    // Get latest catalog entries
    const response = await axios.get(
      'https://www.space-track.org/basicspacedata/query/class/satcat/CURRENT/Y/orderby/LAUNCH%20desc/limit/100/format/json',
      {
        headers: {
          Cookie: cookies[0]
        }
      }
    );

    if (!response.data || response.data.length === 0) {
      logger.info('No Space-Track data found');
      await logPoll('space_track', true, 0);
      return 0;
    }

    const satellites = response.data.map((sat: any) => ({
      source: 'space_track',
      source_url: 'https://www.space-track.org/',
      source_id: `spacetrack_${sat.NORAD_CAT_ID}`,
      raw_data: {
        norad_id: sat.NORAD_CAT_ID,
        object_name: sat.OBJECT_NAME,
        country: sat.COUNTRY,
        launch_date: sat.LAUNCH,
        decay_date: sat.DECAY,
        object_type: sat.OBJECT_TYPE,
        rcs_size: sat.RCS_SIZE
      }
    }));

    const { error } = await supabase
      .from('raw_sightings')
      .insert(satellites);

    if (error) throw error;

    await logPoll('space_track', true, satellites.length);
    logger.info(`Stored ${satellites.length} Space-Track entries`);
    
    return satellites.length;
  } catch (error: any) {
    logger.error('Space-Track polling failed:', error);
    await logPoll('space_track', false, 0, error.message);
    return 0;
  }
}
```

### src/pollers/opensky-poller.ts
```typescript
import axios from 'axios';
import { supabase, logPoll } from '../supabase';
import { logger } from '../logger';

export async function pollOpenSky(): Promise<number> {
  try {
    // Get all aircraft states
    const response = await axios.get(
      'https://opensky-network.org/api/states/all'
    );

    if (!response.data.states || response.data.states.length === 0) {
      logger.info('No OpenSky data found');
      await logPoll('opensky', true, 0);
      return 0;
    }

    // Store recent aircraft positions for cross-referencing
    const aircraft = response.data.states.slice(0, 1000).map((state: any[]) => ({
      source: 'opensky',
      source_url: 'https://opensky-network.org/',
      source_id: `aircraft_${state[0]}_${state[3]}`,
      raw_data: {
        icao24: state[0],
        callsign: state[1]?.trim(),
        origin_country: state[2],
        time_position: state[3],
        last_contact: state[4],
        longitude: state[5],
        latitude: state[6],
        altitude: state[7],
        on_ground: state[8],
        velocity: state[9],
        heading: state[10],
        vertical_rate: state[11]
      }
    }));

    const { error } = await supabase
      .from('raw_sightings')
      .insert(aircraft);

    if (error) throw error;

    await logPoll('opensky', true, aircraft.length);
    logger.info(`Stored ${aircraft.length} OpenSky aircraft positions`);
    
    return aircraft.length;
  } catch (error: any) {
    logger.error('OpenSky polling failed:', error);
    await logPoll('opensky', false, 0, error.message);
    return 0;
  }
}
```

### tsconfig.json
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

### Dockerfile
```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001
USER nodejs

CMD ["node", "dist/index.js"]
```

### .env.example
```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key

# NASA
NASA_API_KEY=DEMO_KEY

# Space-Track.org
SPACETRACK_USERNAME=your-username
SPACETRACK_PASSWORD=your-password

# OpenSky (optional for higher limits)
OPENSKY_USERNAME=your-username
OPENSKY_PASSWORD=your-password

# Logging
LOG_LEVEL=info
```

## Deployment

### Lokal starten
```bash
cd services/api-poller
npm install
cp .env.example .env
# Edit .env
npm run dev
```

### Docker
```bash
docker build -t ufo-api-poller .
docker run -d --env-file .env ufo-api-poller
```

### Fly.io
```bash
fly launch
fly secrets set SUPABASE_URL=your-url
fly secrets set SUPABASE_SERVICE_KEY=your-key
fly deploy
```
