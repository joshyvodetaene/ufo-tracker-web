import { Router } from 'express'
import { SightingsService } from '../lib/supabase'
import { asyncHandler } from '../middleware/errorHandler'
import { createServiceLogger } from '../lib/logger'

const router = Router()
const logger = createServiceLogger('stats')

// GET /api/stats - Get sightings statistics
router.get('/', asyncHandler(async (req, res) => {
  const startTime = Date.now()

  logger.info('Fetching statistics', { ip: req.ip })

  const stats = await SightingsService.getSightingsStats()

  const duration = Date.now() - startTime
  logger.info('Statistics fetched successfully', {
    totalSightings: stats.total_sightings,
    recentCount: stats.recent_count,
    duration: `${duration}ms`
  })

  res.json({
    ...stats,
    generated_at: new Date().toISOString(),
    cache_ttl: 300 // 5 minutes cache
  })
}))

// GET /api/stats/health - Detailed health metrics
router.get('/health', asyncHandler(async (req, res) => {
  const startTime = Date.now()

  logger.info('Fetching detailed health stats', { ip: req.ip })

  // Get various health metrics
  const [stats, databaseHealth] = await Promise.all([
    SightingsService.getSightingsStats(),
    checkDatabaseHealth()
  ])

  const duration = Date.now() - startTime

  const healthMetrics = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    response_time_ms: duration,
    services: {
      database: databaseHealth,
      api: 'healthy'
    },
    metrics: {
      total_sightings: stats.total_sightings,
      recent_sightings_24h: stats.recent_count,
      active_tiers: Object.keys(stats.by_tier).filter(tier => stats.by_tier[tier as keyof typeof stats.by_tier] > 0),
      top_shapes: stats.top_shapes.slice(0, 5)
    },
    memory: {
      used_mb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      total_mb: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
      external_mb: Math.round(process.memoryUsage().external / 1024 / 1024)
    }
  }

  logger.info('Health metrics retrieved', {
    status: healthMetrics.status,
    uptime: healthMetrics.uptime,
    memory_used: healthMetrics.memory.used_mb
  })

  res.json(healthMetrics)
}))

// Database health check helper
async function checkDatabaseHealth(): Promise<{ status: string, response_time_ms: number, error?: string }> {
  const startTime = Date.now()

  try {
    // Simple database query to check connectivity
    const { error } = await SightingsService.getSightings({ page: 1, limit: 1 })

    const responseTime = Date.now() - startTime

    if (error) {
      return {
        status: 'unhealthy',
        response_time_ms: responseTime,
        error: error.message
      }
    }

    return {
      status: 'healthy',
      response_time_ms: responseTime
    }
  } catch (error) {
    const responseTime = Date.now() - startTime

    return {
      status: 'unhealthy',
      response_time_ms: responseTime,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}

export default router