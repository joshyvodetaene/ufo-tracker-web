# UFO Sightings API Backend

A robust Express.js + TypeScript REST API for managing UFO sightings and space anomalies data.

## Features

### 🚀 Core Functionality
- **RESTful API**: Complete CRUD operations for sightings
- **Data Validation**: Comprehensive input validation with Zod schemas
- **Rate Limiting**: Built-in protection against abuse
- **Health Checks**: Multiple health check endpoints
- **Structured Logging**: Pino-based logging with pretty output
- **Error Handling**: Centralized error handling with detailed responses

### 🛡️ Security Features
- **Helmet**: Security headers and CSP
- **CORS**: Configurable cross-origin resource sharing
- **Rate Limiting**: 100 requests per 15 minutes per IP
- **Input Validation**: Zod schema validation for all inputs
- **SQL Injection Protection**: Supabase parameterized queries

### 📊 Monitoring & Observability
- **Health Checks**: `/health`, `/health/live`, `/health/ready`
- **Request Logging**: Detailed request/response logging
- **Performance Metrics**: Response time tracking
- **Database Health**: Real-time database connectivity monitoring

## Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js 4.18+
- **Language**: TypeScript 5.3+
- **Database**: Supabase (PostgreSQL + PostGIS)
- **Caching**: Redis (optional)
- **Logging**: Pino + Pino Pretty
- **Validation**: Zod
- **Security**: Helmet + CORS + Rate Limiting

## Quick Start

### Prerequisites
- Node.js 18+
- Supabase project with database schema
- Redis (optional, for caching)

### Installation

1. **Navigate to API directory:**
```bash
cd apps/api
```

2. **Install dependencies:**
```bash
npm install
```

3. **Set up environment variables:**
```bash
cp .env.example .env
```

4. **Configure your environment:**
```env
# Supabase (required)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key

# Server (optional)
PORT=3001
NODE_ENV=development
LOG_LEVEL=info

# CORS (optional)
ALLOWED_ORIGINS=http://localhost:5173

# Redis (optional)
REDIS_URL=redis://localhost:6379
```

5. **Start development server:**
```bash
npm run dev
```

## Available Scripts

```bash
# Development
npm run dev          # Start development server with hot reload
npm run build        # Build for production
npm run start        # Start production server

# Code Quality
npm run lint         # Run ESLint
npm run format       # Format with Prettier
npm run type-check   # TypeScript type checking
```

## API Endpoints

### Health Checks
- `GET /health` - Basic health check
- `GET /health/live` - Liveness probe (Kubernetes)
- `GET /health/ready` - Readiness probe (Kubernetes)

### Sightings
- `GET /api/v1/sightings` - Get paginated sightings with filtering
- `GET /api/v1/sightings/:id` - Get single sighting by ID
- `POST /api/v1/sightings` - Create new sighting
- `PATCH /api/v1/sightings/:id` - Update sighting (admin only)
- `DELETE /api/v1/sightings/:id` - Delete sighting (admin only)

### Statistics
- `GET /api/v1/stats` - Get sightings statistics
- `GET /api/v1/stats/health` - Detailed health metrics

### API Documentation
- `GET /api/v1` - Interactive API documentation
- `GET /` - Basic API information

## API Usage Examples

### Get Sightings with Filtering
```bash
# Get first page of sightings
curl "http://localhost:3001/api/v1/sightings?page=1&limit=20"

# Filter by tier
curl "http://localhost:3001/api/v1/sightings?tier=tier1,tier2"

# Filter by date range
curl "http://localhost:3001/api/v1/sightings?start_date=2024-01-01T00:00:00Z&end_date=2024-01-31T23:59:59Z"

# Geospatial query (within 50km of coordinates)
curl "http://localhost:3001/api/v1/sightings?lat=52.5200&lng=13.4050&radius_km=50"
```

### Create New Sighting
```bash
curl -X POST "http://localhost:3001/api/v1/sightings" \
  -H "Content-Type: application/json" \
  -d '{
    "datetime": "2024-01-15T20:30:00Z",
    "location": { "lat": 52.5200, "lng": 13.4050 },
    "address": "Berlin, Germany",
    "shape": "disc",
    "duration": "5 minutes",
    "description": "A silent disc-shaped object hovered above the city center.",
    "witness_name": "John Doe",
    "contact_email": "john@example.com"
  }'
```

### Get Statistics
```bash
curl "http://localhost:3001/api/v1/stats"
```

## Request/Response Format

### Success Response
```json
{
  "data": [...],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "total_pages": 5
  }
}
```

### Error Response
```json
{
  "error": "ValidationError",
  "message": "Invalid request data",
  "details": [
    {
      "field": "location.lat",
      "message": "Must be between -90 and 90",
      "code": "too_big"
    }
  ],
  "timestamp": "2024-01-15T20:30:00.000Z"
}
```

## Query Parameters

### Sightings Endpoint
- `page` (number): Page number (default: 1)
- `limit` (number): Items per page, max 100 (default: 20)
- `tier` (string[]): Filter by verification tiers
- `review_status` (string): Filter by review status
- `start_date` (string): ISO 8601 datetime filter
- `end_date` (string): ISO 8601 datetime filter
- `lat` (number): Latitude for geospatial query
- `lng` (number): Longitude for geospatial query
- `radius_km` (number): Search radius in kilometers

## Environment Variables

### Required
- `SUPABASE_URL`: Your Supabase project URL
- `SUPABASE_SERVICE_KEY`: Supabase service role key

### Optional
- `PORT`: Server port (default: 3001)
- `NODE_ENV`: Environment (development/production)
- `LOG_LEVEL`: Logging level (info/debug/warn/error)
- `ALLOWED_ORIGINS`: CORS allowed origins (comma-separated)
- `REDIS_URL`: Redis connection URL for caching

## Database Schema

The API expects the following database tables (included in WP1):

```sql
-- Core sightings table
CREATE TABLE sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  datetime TIMESTAMPTZ NOT NULL,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  address TEXT,
  shape TEXT NOT NULL,
  duration TEXT NOT NULL,
  description TEXT NOT NULL,
  witness_name TEXT,
  contact_email TEXT,
  tier verification_tier DEFAULT 'tier3',
  review_status review_status DEFAULT 'pending',
  flagged_count INTEGER DEFAULT 0,
  media_urls TEXT[],
  source TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);
```

## Error Handling

The API uses centralized error handling with the following error types:

- `ValidationError` (400): Invalid input data
- `NotFound` (404): Resource not found
- `Unauthorized` (401): Authentication required
- `Forbidden` (403): Insufficient permissions
- `TooManyRequests` (429): Rate limit exceeded
- `InternalServerError` (500): Server error

## Rate Limiting

- **Window**: 15 minutes
- **Limit**: 100 requests per IP
- **Response**: HTTP 429 with retry information
- **Headers**: Rate limiting headers included

## Health Checks

### Basic Health Check
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T20:30:00.000Z",
  "services": {
    "api": "healthy",
    "database": "healthy",
    "redis": "healthy"
  },
  "version": "1.0.0",
  "uptime": 3600
}
```

### Detailed Metrics
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T20:30:00.000Z",
  "uptime": 3600,
  "version": "1.0.0",
  "environment": "development",
  "response_time_ms": 45,
  "services": { ... },
  "metrics": {
    "total_sightings": 1500,
    "recent_sightings_24h": 25,
    "active_tiers": ["tier1", "tier2", "tier3"],
    "top_shapes": [
      { "shape": "disc", "count": 450 },
      { "shape": "light", "count": 320 }
    ]
  },
  "memory": {
    "used_mb": 128,
    "total_mb": 256,
    "external_mb": 64
  }
}
```

## Development Tips

### Logging
The API uses Pino for structured logging. In development, logs are pretty-printed:

```bash
# View logs in development
npm run dev

# Change log level
LOG_LEVEL=debug npm run dev
```

### Database Testing
Use the Supabase client directly for testing:

```javascript
import { supabase } from './src/lib/supabase'

// Test database connection
const { data, error } = await supabase.from('sightings').select('count')
```

### API Testing
Use curl or a REST client for testing:

```bash
# Test health endpoint
curl http://localhost:3001/health

# Test API documentation
curl http://localhost:3001/api/v1
```

## Deployment

### Environment Setup
1. Set production environment variables
2. Configure Supabase production instance
3. Set up Redis for production caching
4. Configure CORS origins for production domain

### Build & Start
```bash
npm run build
npm start
```

### Docker Support
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist ./dist
EXPOSE 3001
CMD ["npm", "start"]
```

## Monitoring

### Health Monitoring
- Use `/health` for load balancer health checks
- Use `/health/live` for Kubernetes liveness probes
- Use `/health/ready` for Kubernetes readiness probes

### Log Monitoring
- Logs are structured JSON in production
- Use log aggregation tools (ELK, Datadog, etc.)
- Monitor error rates and response times

### Performance Metrics
- Response time tracking in health endpoints
- Database query performance monitoring
- Memory usage tracking

## Security Considerations

1. **API Keys**: Use service role keys for server-side operations
2. **CORS**: Configure appropriate origins for production
3. **Rate Limiting**: Adjust limits based on usage patterns
4. **Input Validation**: All inputs are validated with Zod schemas
5. **SQL Injection**: Supabase automatically handles parameterized queries
6. **Security Headers**: Helmet provides comprehensive security headers

## Troubleshooting

### Database Connection Issues
- Verify Supabase credentials
- Check network connectivity
- Ensure database schema exists

### Rate Limiting
- Check client IP address
- Verify rate limit configuration
- Use appropriate headers for retry logic

### Validation Errors
- Check request format against Zod schemas
- Verify required fields are present
- Ensure data types are correct

### Performance Issues
- Monitor database query performance
- Check Redis connectivity (if used)
- Review rate limiting configuration