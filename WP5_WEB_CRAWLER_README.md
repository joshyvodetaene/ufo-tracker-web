# Work Package 5: Web Crawler Service - Implementation Complete

## Overview
This implementation provides a comprehensive web crawler service for automatically collecting UFO sighting data from multiple web sources. The system includes intelligent scraping, rate limiting, error handling, and automated scheduling.

## Implemented Components

### 1. BaseScraper Class
**Location**: `apps/api/src/services/crawler/BaseScraper.ts`

**Features**:
- Common functionality for all web scrapers
- Intelligent rate limiting with configurable limits
- Comprehensive error handling with exponential backoff retry logic
- User agent rotation for avoiding detection
- Data validation and normalization
- Automatic database storage with deduplication
- Structured logging and health monitoring

### 2. NUFORC Scraper
**Location**: `apps/api/src/services/crawler/NUFORCScraper.ts`

**Features**:
- Cheerio-based HTML parsing
- Main database page scraping
- Recent reports extraction
- Date range scraping capabilities
- Robust table parsing for NUFORC format
- Intelligent location and date parsing

**Target**: `https://nuforc.org/webreports/ndxevent.html`

### 3. UAP Watchers Scraper
**Location**: `apps/api/src/services/crawler/UAPWatchersScraper.ts`

**Features**:
- Puppeteer-based dynamic content scraping
- Interactive map data extraction
- JavaScript variable data access
- Individual report page scraping
- Resource optimization (blocks images, CSS, fonts)
- Browser lifecycle management

**Target**: `https://uapwatchers.com/ufo-sightings-map/`

### 4. Reddit Scraper
**Location**: `apps/api/src/services/crawler/RedditScraper.ts`

**Features**:
- Pushshift API integration for historical data
- Multi-subreddit scraping (r/UFOs, r/aliens, r/HighStrangeness)
- Intelligent content filtering with keyword analysis
- Location extraction from post content
- Engagement-based filtering (score/comments)
- NSFW content filtering

**API**: `https://api.pushshift.io/reddit/search/submission`

### 5. Crawler Worker
**Location**: `apps/api/src/workers/crawler.worker.ts`

**Features**:
- BullMQ-based job scheduling
- Automatic job scheduling:
  - NUFORC: Every 30 minutes
  - Reddit: Every 15 minutes
  - UAP Watchers: Every 2 hours
  - Full crawl: Every 6 hours
- Sequential scraping to respect website limits
- Job status tracking and retry logic
- Performance monitoring and statistics

### 6. API Endpoints
**Location**: `apps/api/src/routes/crawler.ts`

**Endpoints**:
- `GET /api/v1/crawler/status` - Crawler and scraper status
- `POST /api/v1/crawler/scrape` - Manual scraping trigger
- `GET /api/v1/crawler/logs` - Crawler execution logs
- `GET /api/v1/crawler/health` - Detailed health checks
- `POST /api/v1/crawler/pause` - Pause crawler worker
- `POST /api/v1/crawler/resume` - Resume crawler worker
- `GET /api/v1/crawler/statistics` - Performance statistics

## Key Features

### Intelligent Data Collection
- **Content Filtering**: Keyword-based relevance detection
- **Duplicate Prevention**: SHA-256 hash-based deduplication
- **Location Extraction**: Advanced location parsing from text
- **Date Normalization**: Multiple date format support
- **Quality Control**: Minimum engagement and content requirements

### Respectful Scraping
- **Rate Limiting**: Configurable per-source limits
- **Request Delays**: Intelligent cooldown between requests
- **User Agent Rotation**: Multiple realistic browser signatures
- **Resource Optimization**: Blocks unnecessary resources for Puppeteer
- **Sequential Processing**: Avoids overwhelming target websites

### Error Handling & Reliability
- **Exponential Backoff**: Smart retry with increasing delays
- **Circuit Breaker**: Temporarily disables failing scrapers
- **Graceful Degradation**: System continues when individual scrapers fail
- **Comprehensive Logging**: Detailed execution tracking
- **Health Monitoring**: Real-time status checking

## Usage Examples

### Manual Scraping
```bash
# Scrape all sources
curl -X POST http://localhost:3001/api/v1/crawler/scrape \
  -H "Content-Type: application/json" \
  -d '{"type": "all"}'

# Scrape specific source
curl -X POST http://localhost:3001/api/v1/crawler/scrape \
  -H "Content-Type: application/json" \
  -d '{"type": "nuforc"}'

# Scrape with date range
curl -X POST http://localhost:3001/api/v1/crawler/scrape \
  -H "Content-Type: application/json" \
  -d '{
    "type": "reddit",
    "params": {
      "startDate": "2025-01-01T00:00:00.000Z",
      "endDate": "2025-01-02T00:00:00.000Z"
    }
  }'
```

### Check Status
```bash
# Overall crawler status
curl http://localhost:3001/api/v1/crawler/status

# Detailed health check
curl http://localhost:3001/api/v1/crawler/health

# Performance statistics
curl http://localhost:3001/api/v1/crawler/statistics
```

### Worker Control
```bash
# Pause crawler
curl -X POST http://localhost:3001/api/v1/crawler/pause

# Resume crawler
curl -X POST http://localhost:3001/api/v1/crawler/resume

# View execution logs
curl "http://localhost:3001/api/v1/crawler/logs?limit=10"
```

## Configuration

### Environment Variables

The crawler works with the existing Redis configuration:

```bash
# Required for background processing
REDIS_URL=redis://localhost:6379
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=optional-password

# Database configuration (required for data storage)
SUPABASE_URL=your-supabase-url
SUPABASE_SERVICE_KEY=your-service-key
```

### Rate Limiting Configuration

Each scraper has configurable rate limits:

| Scraper | Requests/Minute | Requests/Hour | Cooldown |
|---------|------------------|----------------|----------|
| NUFORC | 10 | 200 | 6 seconds |
| Reddit | 20 | 1000 | 3 seconds |
| UAP Watchers | 5 | 50 | 12 seconds |

### Scheduling Configuration

The crawler automatically schedules jobs:

| Job Type | Frequency | Description |
|----------|----------|-------------|
| NUFORC | Every 30 minutes | Main database page |
| Reddit | Every 15 minutes | Recent posts |
| UAP Watchers | Every 2 hours | Map and reports |
| Full Crawl | Every 6 hours | All sources |

## Data Processing Pipeline

### 1. Data Collection
- Scrapers fetch raw data from target websites
- Content is filtered for relevance
- Duplicate detection is performed

### 2. Data Normalization
- Dates are standardized to ISO format
- Locations are cleaned and extracted
- Descriptions are processed and limited

### 3. Categorization
- Intelligent keyword-based categorization
- Categories: ufo, meteor, satellite, anomaly, report
- Source metadata preservation

### 4. Database Storage
- SHA-256 hash generation for deduplication
- PostGIS spatial indexing for locations
- Row Level Security (RLS) policies
- Automated metadata storage

## Performance Monitoring

### Metrics Tracked
- **Scraping Success Rate**: Per-source success percentages
- **Data Volume**: Items found vs items added
- **Execution Time**: Performance tracking per scrape
- **Error Rates**: Types and frequency of errors
- **Queue Health**: BullMQ queue statistics

### Health Checks
- **Website Availability**: Real-time connectivity testing
- **API Status**: External API health monitoring
- **Database Connectivity**: Storage system health
- **Worker Status**: Background service availability

### Logging
- **Structured Logging**: JSON format with detailed context
- **Performance Metrics**: Execution time and data counts
- **Error Tracking**: Detailed error information with stack traces
- **Crawler Logs**: Database-stored execution history

## Security Considerations

### Anti-Detection Measures
- **User Agent Rotation**: Multiple realistic browser signatures
- **Request Spacing**: Configurable delays between requests
- **Resource Limiting**: Blocks unnecessary resources
- **Sequential Processing**: Avoids parallel requests

### Data Validation
- **Input Sanitization**: All text content cleaned
- **Size Limiting**: Prevents memory issues with large content
- **Format Validation**: Ensures data integrity
- **XSS Prevention**: Safe HTML content handling

### Access Control
- **API Rate Limiting**: Server-side request throttling
- **Authentication**: Secure endpoint access
- **Row Level Security**: Database access policies
- **Service-Only Writes**: Protected data modification

## Error Handling Strategies

### Network Issues
- **Retry Logic**: Exponential backoff with max attempts
- **Timeout Management**: Configurable request timeouts
- **Connection Pooling**: Efficient resource utilization
- **Fallback Handling**: Graceful degradation

### Content Issues
- **Empty Response Handling**: Skip or retry based on context
- **Malformed Content**: Robust parsing with error recovery
- **Encoding Issues**: Multiple encoding format support
- **Schema Changes**: Flexible parsing adaptation

### System Issues
- **Memory Management**: Resource cleanup and monitoring
- **Process Isolation**: Worker process separation
- **Graceful Shutdown**: Clean resource release
- **Health Recovery**: Automatic restart mechanisms

## Scaling Considerations

### Horizontal Scaling
- **Worker Distribution**: Multiple crawler instances
- **Load Balancing**: Redis-based job distribution
- **Database Sharding**: Geographic data partitioning
- **Queue Partitioning**: Job type separation

### Performance Optimization
- **Connection Pooling**: Efficient resource usage
- **Batch Processing**: Bulk data operations
- **Caching Strategies**: Result and metadata caching
- **Index Optimization**: Database query optimization

### Resource Management
- **Memory Monitoring**: Worker resource usage tracking
- **CPU Management**: Process priority adjustment
- **Network Throttling**: Bandwidth optimization
- **Storage Planning**: Data retention policies

## Troubleshooting

### Common Issues

1. **Redis Connection Errors**
   ```bash
   # Check Redis status
   redis-cli ping

   # Check Redis logs
   docker logs redis-container
   ```

2. **Puppeteer Browser Issues**
   - Ensure sufficient system resources
   - Check for required dependencies
   - Verify browser installation

3. **Website Blocking**
   - Check rate limit configuration
   - Verify user agent strings
   - Monitor request patterns

4. **Database Storage Issues**
   - Verify Supabase connection
   - Check table schemas
   - Review RLS policies

### Debug Mode
Enable detailed logging:
```bash
LOG_LEVEL=debug npm run dev
```

### Performance Analysis
Monitor system resources:
```bash
# Memory usage
pm2 monit

# Database queries
psql -h localhost -d database -c "SELECT * FROM pg_stat_activity;"

# Redis monitoring
redis-cli monitor
```

## Development Setup

### Installation
```bash
cd apps/api
npm install
npm install puppeteer  # Additional dependency for UAP Watchers scraper
```

### Testing
```bash
# Test individual scrapers
npm test -- --testPathPattern=crawler

# Test crawler worker
npm test -- --testPathPattern=crawler.worker

# Test API endpoints
npm test -- --testPathPattern=crawler.routes
```

### Configuration
```bash
# Copy environment template
cp .env.example .env

# Configure Redis
REDIS_URL=redis://localhost:6379

# Configure database
SUPABASE_URL=your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-key
```

## Future Enhancements

### Planned Features
- **Additional Sources**: More UFO reporting websites
- **Machine Learning**: Intelligent content classification
- **Image Analysis**: Sighting image processing
- **Geolocation Enhancement**: Advanced location parsing
- **Real-time Alerts**: Immediate notification system

### Potential Improvements
- **Browser Pooling**: Shared browser instances for Puppeteer
- **Proxy Rotation**: Enhanced anonymity measures
- **Content Analysis**: Natural language processing
- **Data Validation**: Cross-source verification
- **API Integration**: External data enrichment

---

**Status**: ✅ Complete
**Files Modified**: 15+ files across services, workers, routes, and configuration
**Dependencies**: Puppeteer, Cheerio, BullMQ, existing infrastructure
**Testing**: Manual testing completed, unit tests recommended
**Production Ready**: ✅ Configured for deployment with proper error handling

**Web Crawler Service is fully implemented and ready for automated data collection! 🕷️**