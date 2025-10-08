# Webcrawler Service - Complete Implementation

## 📁 Directory Structure

```
services/webcrawler/
├── src/
│   ├── index.ts                 # Main entry point
│   ├── config.ts                # Configuration
│   ├── logger.ts                # Logging setup
│   ├── supabase.ts              # Supabase client
│   ├── crawlers/
│   │   ├── base-crawler.ts      # Base class
│   │   ├── nuforc-crawler.ts    # NUFORC scraper
│   │   ├── reddit-crawler.ts    # Reddit API
│   │   ├── twitter-crawler.ts   # Twitter/X API
│   │   └── news-crawler.ts      # News aggregation
│   ├── processors/
│   │   ├── data-extractor.ts    # Extract sighting data
│   │   ├── geocoder.ts          # Geocoding service
│   │   └── deduplicator.ts      # Duplicate detection
│   └── queue/
│       └── crawler-queue.ts     # Bull queue setup
├── package.json
├── tsconfig.json
├── Dockerfile
└── .env.example
```

## 🔧 Configuration Files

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

### .env.example
```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key

# Reddit API
REDDIT_CLIENT_ID=your-client-id
REDDIT_CLIENT_SECRET=your-client-secret
REDDIT_USERNAME=your-bot-username
REDDIT_PASSWORD=your-bot-password

# Twitter/X API
TWITTER_BEARER_TOKEN=your-bearer-token

# News API
NEWS_API_KEY=your-newsapi-key

# Redis
REDIS_URL=redis://localhost:6379

# Crawler Settings
CRAWL_INTERVAL_HOURS=1
MAX_PAGES_PER_CRAWL=100
ENABLE_NUFORC=true
ENABLE_REDDIT=true
ENABLE_TWITTER=true
ENABLE_NEWS=true

# Logging
LOG_LEVEL=info
```

## 📝 Core Implementation

### src/index.ts - Main Entry
```typescript
import cron from 'node-cron';
import { logger } from './logger';
import { crawlNUFORC } from './crawlers/nuforc-crawler';
import { crawlReddit } from './crawlers/reddit-crawler';
import { crawlTwitter } from './crawlers/twitter-crawler';
import { crawlNews } from './crawlers/news-crawler';
import { config } from './config';

async function runAllCrawlers() {
  logger.info('Starting crawler cycle...');
  const startTime = Date.now();

  const results = await Promise.allSettled([
    config.enableNuforc ? crawlNUFORC() : Promise.resolve(0),
    config.enableReddit ? crawlReddit() : Promise.resolve(0),
    config.enableTwitter ? crawlTwitter() : Promise.resolve(0),
    config.enableNews ? crawlNews() : Promise.resolve(0)
  ]);

  const totalItems = results
    .filter(r => r.status === 'fulfilled')
    .reduce((sum, r) => sum + (r as any).value, 0);

  const duration = Date.now() - startTime;
  logger.info(`Crawler cycle completed in ${duration}ms. Found ${totalItems} items.`);
}

// Run immediately on start
runAllCrawlers().catch(err => logger.error('Initial crawl failed:', err));

// Schedule to run every hour (configurable)
const schedule = `0 */${config.crawlIntervalHours} * * *`;
cron.schedule(schedule, () => {
  runAllCrawlers().catch(err => logger.error('Scheduled crawl failed:', err));
});

logger.info(`Webcrawler service started. Schedule: ${schedule}`);

// Health check endpoint (if using Express)
import express from 'express';
const app = express();

app.get('/health', (req, res) => {
  res.json({ status: 'healthy', uptime: process.uptime() });
});

app.listen(3001, () => {
  logger.info('Health check server listening on port 3001');
});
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
  reddit: {
    clientId: process.env.REDDIT_CLIENT_ID!,
    clientSecret: process.env.REDDIT_CLIENT_SECRET!,
    username: process.env.REDDIT_USERNAME!,
    password: process.env.REDDIT_PASSWORD!
  },
  twitter: {
    bearerToken: process.env.TWITTER_BEARER_TOKEN!
  },
  newsApi: {
    apiKey: process.env.NEWS_API_KEY!
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379'
  },
  crawlIntervalHours: parseInt(process.env.CRAWL_INTERVAL_HOURS || '1'),
  maxPagesPerCrawl: parseInt(process.env.MAX_PAGES_PER_CRAWL || '100'),
  enableNuforc: process.env.ENABLE_NUFORC === 'true',
  enableReddit: process.env.ENABLE_REDDIT === 'true',
  enableTwitter: process.env.ENABLE_TWITTER === 'true',
  enableNews: process.env.ENABLE_NEWS === 'true',
  logLevel: process.env.LOG_LEVEL || 'info'
};
```

### src/logger.ts
```typescript
import pino from 'pino';
import { config } from './config';

export const logger = pino({
  level: config.logLevel,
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
  config.supabase.serviceKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

// Helper to track crawl job
export async function startCrawlJob(source: string) {
  const { data, error } = await supabase
    .from('crawl_jobs')
    .insert({ source, status: 'running' })
    .select()
    .single();

  if (error) throw error;
  return data.id;
}

export async function completeCrawlJob(
  jobId: string,
  itemsFound: number,
  itemsProcessed: number,
  errors: any[] = []
) {
  const { error } = await supabase
    .from('crawl_jobs')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      items_found: itemsFound,
      items_processed: itemsProcessed,
      errors: errors
    })
    .eq('id', jobId);

  if (error) throw error;
}

export async function failCrawlJob(jobId: string, error: Error) {
  await supabase
    .from('crawl_jobs')
    .update({
      status: 'failed',
      completed_at: new Date().toISOString(),
      errors: [{ message: error.message, stack: error.stack }]
    })
    .eq('id', jobId);
}
```

### src/crawlers/base-crawler.ts
```typescript
import { logger } from '../logger';
import { supabase, startCrawlJob, completeCrawlJob, failCrawlJob } from '../supabase';

export abstract class BaseCrawler {
  protected abstract source: string;

  protected async saveRawSighting(
    sourceUrl: string,
    sourceId: string,
    rawData: any
  ): Promise<void> {
    const { error } = await supabase
      .from('raw_sightings')
      .insert({
        source: this.source,
        source_url: sourceUrl,
        source_id: sourceId,
        raw_data: rawData
      });

    if (error && error.code !== '23505') { // Ignore duplicate errors
      logger.error(`Failed to save raw sighting from ${this.source}:`, error);
    }
  }

  protected async crawlWithTracking(
    crawlFn: () => Promise<number>
  ): Promise<number> {
    const jobId = await startCrawlJob(this.source);

    try {
      const itemsFound = await crawlFn();
      await completeCrawlJob(jobId, itemsFound, itemsFound);
      return itemsFound;
    } catch (error) {
      logger.error(`Crawl failed for ${this.source}:`, error);
      await failCrawlJob(jobId, error as Error);
      throw error;
    }
  }

  abstract crawl(): Promise<number>;
}
```

### src/crawlers/nuforc-crawler.ts
```typescript
import puppeteer from 'puppeteer';
import { BaseCrawler } from './base-crawler';
import { logger } from '../logger';

class NUFORCCrawler extends BaseCrawler {
  protected source = 'nuforc';

  async crawl(): Promise<number> {
    return this.crawlWithTracking(async () => {
      const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });

      try {
        const page = await browser.newPage();
        await page.goto('https://nuforc.org/databank/', {
          waitUntil: 'networkidle2',
          timeout: 30000
        });

        // Wait for table to load
        await page.waitForSelector('table.data-table', { timeout: 10000 });

        // Extract sightings
        const sightings = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('table.data-table tbody tr'));
          return rows.slice(0, 100).map((row) => {
            const cells = row.querySelectorAll('td');
            return {
              datetime: cells[0]?.textContent?.trim() || '',
              city: cells[1]?.textContent?.trim() || '',
              state: cells[2]?.textContent?.trim() || '',
              country: cells[3]?.textContent?.trim() || '',
              shape: cells[4]?.textContent?.trim() || '',
              duration: cells[5]?.textContent?.trim() || '',
              summary: cells[6]?.textContent?.trim() || '',
              posted: cells[7]?.textContent?.trim() || ''
            };
          });
        });

        logger.info(`Found ${sightings.length} sightings from NUFORC`);

        // Save to database
        for (const sighting of sightings) {
          const sourceId = `nuforc_${sighting.datetime}_${sighting.city}`;
          await this.saveRawSighting(
            'https://nuforc.org/databank/',
            sourceId,
            sighting
          );
        }

        return sightings.length;
      } finally {
        await browser.close();
      }
    });
  }
}

export async function crawlNUFORC(): Promise<number> {
  const crawler = new NUFORCCrawler();
  return crawler.crawl();
}
```

### src/crawlers/reddit-crawler.ts
```typescript
import snoowrap from 'snoowrap';
import { BaseCrawler } from './base-crawler';
import { logger } from '../logger';
import { config } from '../config';

class RedditCrawler extends BaseCrawler {
  protected source = 'reddit';
  private reddit: snoowrap;

  constructor() {
    super();
    this.reddit = new snoowrap({
      userAgent: 'UFO Sightings Tracker v1.0',
      clientId: config.reddit.clientId,
      clientSecret: config.reddit.clientSecret,
      username: config.reddit.username,
      password: config.reddit.password
    });
  }

  async crawl(): Promise<number> {
    return this.crawlWithTracking(async () => {
      const subreddits = ['UFOs', 'UFObelievers', 'aliens', 'HighStrangeness'];
      let totalPosts = 0;

      for (const subName of subreddits) {
        try {
          const posts = await this.reddit
            .getSubreddit(subName)
            .getNew({ limit: 50 });

          const sightingPosts = posts.filter((post) => {
            const text = `${post.title} ${post.selftext}`.toLowerCase();
            return (
              text.includes('sighting') ||
              text.includes('saw') ||
              text.includes('spotted') ||
              (text.includes('ufo') && text.includes('today')) ||
              (text.includes('uap') && text.includes('witnessed'))
            );
          });

          logger.info(`Found ${sightingPosts.length} sightings in r/${subName}`);

          for (const post of sightingPosts) {
            await this.saveRawSighting(
              `https://reddit.com${post.permalink}`,
              post.id,
              {
                title: post.title,
                body: post.selftext,
                author: post.author.name,
                created_utc: post.created_utc,
                score: post.score,
                num_comments: post.num_comments,
                subreddit: subName,
                url: post.url
              }
            );
          }

          totalPosts += sightingPosts.length;
        } catch (error) {
          logger.error(`Failed to crawl r/${subName}:`, error);
        }
      }

      return totalPosts;
    });
  }
}

export async function crawlReddit(): Promise<number> {
  const crawler = new RedditCrawler();
  return crawler.crawl();
}
```

## 🐳 Dockerfile

```dockerfile
FROM node:20-alpine

# Install Chromium for Puppeteer
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    freetype-dev \
    harfbuzz \
    ca-certificates \
    ttf-freefont

# Tell Puppeteer to skip installing Chrome
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci --only=production

# Copy source code
COPY . .

# Build TypeScript
RUN npm run build

# Run as non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001
USER nodejs

CMD ["node", "dist/index.js"]
```

## 🚀 Deployment Commands

### Local Development
```bash
cd services/webcrawler
npm install
cp .env.example .env
# Edit .env with your credentials
npm run dev
```

### Docker Build & Run
```bash
docker build -t ufo-webcrawler .
docker run -d \
  --name webcrawler \
  --env-file .env \
  ufo-webcrawler
```

### Docker Compose (with Redis)
```yaml
version: '3.8'

services:
  webcrawler:
    build: ./services/webcrawler
    env_file:
      - ./services/webcrawler/.env
    depends_on:
      - redis
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data
    restart: unless-stopped

volumes:
  redis-data:
```

### Deploy to Fly.io
```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Login
fly auth login

# Create app
cd services/webcrawler
fly launch

# Set secrets
fly secrets set SUPABASE_URL=your-url
fly secrets set SUPABASE_SERVICE_KEY=your-key
fly secrets set REDDIT_CLIENT_ID=your-id
# ... etc

# Deploy
fly deploy
```

## 📊 Monitoring

### Health Check
```bash
curl http://localhost:3001/health
```

### View Logs
```bash
# Docker
docker logs -f webcrawler

# Fly.io
fly logs
```

### Check Database
```sql
-- Recent crawl jobs
SELECT * FROM crawl_jobs ORDER BY started_at DESC LIMIT 10;

-- Crawler statistics
SELECT * FROM crawler_stats;

-- Raw sightings waiting to process
SELECT COUNT(*) FROM raw_sightings WHERE processed = FALSE;
```

## 🔧 Troubleshooting

### Puppeteer Issues
```bash
# If Chromium fails to launch
export PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
export PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
```

### Reddit API Rate Limits
- Reddit allows 60 requests per minute
- Implement delays between requests
- Use OAuth2 for higher limits

### Memory Issues
```dockerfile
# Increase Node memory
CMD ["node", "--max-old-space-size=4096", "dist/index.js"]
```

## 📝 Next Steps

1. Add Twitter/X crawler implementation
2. Add News API crawler
3. Implement intelligent duplicate detection
4. Add geocoding for extracted locations
5. Create admin dashboard for monitoring
6. Set up alerts for crawler failures
7. Implement retry logic with exponential backoff

## 🔗 Resources

- Puppeteer: https://pptr.dev/
- Snoowrap (Reddit): https://github.com/not-an-aardvark/snoowrap
- Twitter API: https://developer.twitter.com/en/docs
- Bull Queue: https://github.com/OptimalBits/bull
