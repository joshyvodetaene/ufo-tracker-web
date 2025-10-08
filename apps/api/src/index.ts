import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import dotenv from 'dotenv'
import { createServiceLogger } from './lib/logger'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'

// Import routes
import sightingsRouter from './routes/sightings'
import statsRouter from './routes/stats'
import healthRouter from './routes/health'
import apiIntegrationsRouter from './routes/api-integrations'
import crawlerRouter, { initializeCrawlerWorker } from './routes/crawler'
import geocodingRouter from './routes/geocoding'

// Import workers
import { startAPIPoller } from './workers/api-poller.worker'
import { startCrawler } from './workers/crawler.worker'

// Load environment variables
dotenv.config()

const app = express()
const PORT = process.env.PORT || 3001
const logger = createServiceLogger('server')

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'TooManyRequests',
    message: 'Rate limit exceeded. Please try again later.',
    timestamp: new Date().toISOString()
  },
  standardHeaders: true,
  legacyHeaders: false,
})

// Middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}))

app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:5173'],
  credentials: true
}))

app.use(limiter)
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))

// Request logging middleware
app.use((req, res, next) => {
  logger.info('Incoming request', {
    method: req.method,
    url: req.url,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  })
  next()
})

// Health check routes (no rate limiting)
app.use('/health', healthRouter)

// API routes
app.use('/api/v1/sightings', sightingsRouter)
app.use('/api/v1/stats', statsRouter)
app.use('/api/v1/integrations', apiIntegrationsRouter)
app.use('/api/v1/crawler', crawlerRouter)
app.use('/api/v1/geocoding', geocodingRouter)

// API documentation endpoint
app.get('/api/v1', (req, res) => {
  res.json({
    name: 'UFO Sightings API',
    version: '1.0.0',
    description: 'RESTful API for UFO sightings and space anomalies tracking',
    endpoints: {
      health: {
        'GET /health': 'Basic health check',
        'GET /health/live': 'Liveness probe',
        'GET /health/ready': 'Readiness probe'
      },
      sightings: {
        'GET /api/v1/sightings': 'Get sightings with pagination and filtering',
        'GET /api/v1/sightings/:id': 'Get single sighting by ID',
        'POST /api/v1/sightings': 'Create new sighting',
        'PATCH /api/v1/sightings/:id': 'Update sighting (admin only)',
        'DELETE /api/v1/sightings/:id': 'Delete sighting (admin only)'
      },
      stats: {
        'GET /api/v1/stats': 'Get sightings statistics',
        'GET /api/v1/stats/health': 'Detailed health metrics'
      },
      integrations: {
        'GET /api/v1/integrations/status': 'Get status of all API integrations',
        'GET /api/v1/integrations/stats': 'Get statistics for API integration data',
        'POST /api/v1/integrations/poll': 'Manually trigger API polling',
        'GET /api/v1/integrations/sightings': 'Get API sightings with filtering',
        'GET /api/v1/integrations/recent': 'Get recent API sightings (last 24 hours)',
        'GET /api/v1/integrations/logs': 'Get crawler logs',
        'DELETE /api/v1/integrations/cleanup': 'Clean up old API sightings'
      },
      crawler: {
        'GET /api/v1/crawler/status': 'Get crawler and scraper status',
        'POST /api/v1/crawler/start-sightings': 'Start real UFO data collection from web sources',
        'POST /api/v1/crawler/scrape': 'Manually trigger web scraping',
        'GET /api/v1/crawler/sources': 'Get data source status and availability',
        'POST /api/v1/crawler/add-sample-data': 'Add sample UFO sighting data for testing',
        'GET /api/v1/crawler/logs': 'Get crawler execution logs',
        'GET /api/v1/crawler/health': 'Detailed health check for all scrapers',
        'POST /api/v1/crawler/pause': 'Pause the crawler worker',
        'POST /api/v1/crawler/resume': 'Resume the crawler worker',
        'GET /api/v1/crawler/statistics': 'Get crawler performance statistics'
      },
      geocoding: {
        'GET /api/v1/geocoding/search': 'Geocode an address to coordinates',
        'GET /api/v1/geocoding/reverse': 'Reverse geocode coordinates to address',
        'POST /api/v1/geocoding/batch': 'Batch geocode multiple addresses',
        'GET /api/v1/geocoding/cache/stats': 'Get geocoding cache statistics',
        'POST /api/v1/geocoding/cache/cleanup': 'Clean up old cache entries'
      },
      processing: {
        'POST /api/v1/processing/normalize': 'Normalize sighting data',
        'POST /api/v1/processing/deduplicate': 'Remove duplicate sightings',
        'POST /api/v1/processing/validate': 'Validate sighting data',
        'POST /api/v1/processing/autofix': 'Auto-fix validation issues',
        'POST /api/v1/processing/spam-check': 'Check if sighting is spam',
        'POST /api/v1/processing/pipeline': 'Complete data processing pipeline'
      }
    },
    documentation: 'https://github.com/your-repo/ufo-sightings',
    timestamp: new Date().toISOString()
  })
})

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'UFO Sightings API',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      health: '/health',
      api: '/api/v1',
      docs: '/api/v1'
    },
    timestamp: new Date().toISOString()
  })
})

// Error handling middleware (must be last)
app.use(notFoundHandler)
app.use(errorHandler)

// Start server
app.listen(PORT, async () => {
  logger.info('🚀 UFO Sightings API started', {
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
    version: process.env.npm_package_version || '1.0.0'
  })

  console.log(`🚀 UFO Sightings API running on port ${PORT}`)
  console.log(`📊 Health check: http://localhost:${PORT}/health`)
  console.log(`📚 API docs: http://localhost:${PORT}/api/v1`)

  // Start API poller worker only if Redis is properly configured
  if (process.env.REDIS_URL || process.env.REDIS_HOST) {
    try {
      const redisConnection = {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
        password: process.env.REDIS_PASSWORD,
      }

      // Test Redis connection before starting worker
      const Redis = require('ioredis')
      const testRedis = new Redis(redisConnection)

      testRedis.on('error', () => {
        // Connection failed, worker won't start
      })

      const pingResult = await Promise.race([
        testRedis.ping(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Redis connection timeout')), 3000)
        )
      ])

      if (pingResult === 'PONG') {
        await testRedis.quit()

        await startAPIPoller(redisConnection, {
          spaceTrack: process.env.SPACETRACK_USERNAME && process.env.SPACETRACK_PASSWORD ? {
            username: process.env.SPACETRACK_USERNAME,
            password: process.env.SPACETRACK_PASSWORD,
          } : undefined,
          openSky: process.env.OPENSKY_USERNAME && process.env.OPENSKY_PASSWORD ? {
            username: process.env.OPENSKY_USERNAME,
            password: process.env.OPENSKY_PASSWORD,
          } : undefined,
          nasa: process.env.NASA_API_KEY ? {
            apiKey: process.env.NASA_API_KEY,
          } : undefined,
        })

        console.log(`🔄 API poller worker started successfully`)

        // Start crawler worker
        try {
          await startCrawler(redisConnection)
          console.log(`🕸️ Crawler worker started successfully`)
        } catch (error) {
          logger.warn('Crawler worker not started - error:', error)
          console.log(`⚠️ Crawler worker not started (configuration error)`)
        }
      } else {
        throw new Error('Redis ping failed')
      }
    } catch (error) {
      logger.warn('API poller worker not started - Redis unavailable:', error)
      console.log(`⚠️ API poller worker not started (Redis connection failed)`)
      console.log(`   To enable: Start Redis server or configure REDIS_URL`)
    }
  } else {
    console.log(`ℹ️ Redis not configured - Background workers disabled`)
    console.log(`   To enable: Set REDIS_URL or REDIS_HOST environment variable`)
  }
})

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully')
  process.exit(0)
})

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully')
  process.exit(0)
})

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', { promise, reason: reason.toString() })
})

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error)
  process.exit(1)
})