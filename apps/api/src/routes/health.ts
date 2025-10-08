import { Router } from 'express'
import { Redis } from 'ioredis'
import { asyncHandler } from '../middleware/errorHandler'
import { createServiceLogger } from '../lib/logger'
import type { HealthCheck } from '../types'

const router = Router()
const logger = createServiceLogger('health')

// Basic health check endpoint
router.get('/', asyncHandler(async (req, res) => {
  const startTime = Date.now()

  logger.info('Health check requested', { ip: req.ip })

  // Check service health
  const health: HealthCheck = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      api: 'healthy',
      database: 'unknown',
      redis: 'unknown'
    },
    version: process.env.npm_package_version || '1.0.0',
    uptime: process.uptime()
  }

  // Check database health
  try {
    // Simple database connectivity check
    const { SightingsService } = await import('../lib/supabase')
    await SightingsService.getSightings({ page: 1, limit: 1 })
    health.services.database = 'healthy'
  } catch (error) {
    health.services.database = 'unhealthy'
    health.status = 'unhealthy'
    logger.error('Database health check failed', { error: error instanceof Error ? error.message : 'Unknown error' })
  }

  // Check Redis health (if configured)
  try {
    const redisUrl = process.env.REDIS_URL
    if (redisUrl) {
      const redis = new Redis(redisUrl)
      await redis.ping()
      await redis.quit()
      health.services.redis = 'healthy'
    } else {
      health.services.redis = 'not_configured'
    }
  } catch (error) {
    health.services.redis = 'unhealthy'
    health.status = 'unhealthy'
    logger.error('Redis health check failed', { error: error instanceof Error ? error.message : 'Unknown error' })
  }

  const duration = Date.now() - startTime
  const isHealthy = Object.values(health.services).every(
    service => service === 'healthy' || service === 'not_configured'
  )

  if (!isHealthy) {
    health.status = 'unhealthy'
  }

  logger.info('Health check completed', {
    status: health.status,
    duration: `${duration}ms`,
    services: health.services
  })

  res.status(isHealthy ? 200 : 503).json(health)
}))

// Simple liveness probe
router.get('/live', (req, res) => {
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  })
})

// Simple readiness probe
router.get('/ready', asyncHandler(async (req, res) => {
  const startTime = Date.now()

  // Check if critical services are ready
  let databaseReady = false
  let redisReady = false

  // Check database
  try {
    const { SightingsService } = await import('../lib/supabase')
    await SightingsService.getSightings({ page: 1, limit: 1 })
    databaseReady = true
  } catch (error) {
    logger.error('Database readiness check failed', { error: error instanceof Error ? error.message : 'Unknown error' })
  }

  // Check Redis
  try {
    const redisUrl = process.env.REDIS_URL
    if (redisUrl) {
      const redis = new Redis(redisUrl)
      await redis.ping()
      await redis.quit()
      redisReady = true
    }
  } catch (error) {
    logger.error('Redis readiness check failed', { error: error instanceof Error ? error.message : 'Unknown error' })
  }

  const duration = Date.now() - startTime
  const isReady = databaseReady // Database is critical, Redis is optional

  const readiness = {
    status: isReady ? 'ready' : 'not_ready',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    checks: {
      database: databaseReady ? 'ready' : 'not_ready',
      redis: redisReady ? 'ready' : 'not_ready'
    },
    response_time_ms: duration
  }

  logger.info('Readiness check completed', {
    status: readiness.status,
    database: readiness.checks.database,
    redis: readiness.checks.redis
  })

  res.status(isReady ? 200 : 503).json(readiness)
}))

export default router