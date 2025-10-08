import { Router } from 'express'
import { APIIntegrationService } from '../services/APIIntegrationService'
import { asyncHandler } from '../middleware/errorHandler'
import { logger } from '../lib/logger'
import { supabase } from '../lib/supabase'

const router = Router()
let apiService: APIIntegrationService

// Initialize API service with configuration from environment
function getAPIService(): APIIntegrationService {
  if (!apiService) {
    const config: any = {}

    // Space-Track credentials
    if (process.env.SPACETRACK_USERNAME && process.env.SPACETRACK_PASSWORD) {
      config.spaceTrack = {
        username: process.env.SPACETRACK_USERNAME,
        password: process.env.SPACETRACK_PASSWORD,
      }
    }

    // OpenSky credentials
    if (process.env.OPENSKY_USERNAME && process.env.OPENSKY_PASSWORD) {
      config.openSky = {
        username: process.env.OPENSKY_USERNAME,
        password: process.env.OPENSKY_PASSWORD,
      }
    }

    // NASA API key
    if (process.env.NASA_API_KEY) {
      config.nasa = {
        apiKey: process.env.NASA_API_KEY,
      }
    }

    apiService = new APIIntegrationService(config)
  }

  return apiService
}

// GET /api/integrations/status - Get status of all API integrations
router.get('/status', asyncHandler(async (req, res) => {
  logger.info('Fetching API integration status', { ip: req.ip })

  const service = getAPIService()
  const statuses = await service.getAPIStatus()

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    apis: statuses,
  })
}))

// GET /api/integrations/stats - Get statistics for API integration data
router.get('/stats', asyncHandler(async (req, res) => {
  logger.info('Fetching API integration stats', { ip: req.ip })

  const service = getAPIService()
  const stats = await service.getStats()

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    ...stats,
  })
}))

// POST /api/integrations/poll - Manually trigger API polling
router.post('/poll', asyncHandler(async (req, res) => {
  const { type = 'latest', params } = req.body

  logger.info(`Manual API poll triggered: ${type}`, { ip: req.ip, params })

  const service = getAPIService()
  let result: any

  switch (type) {
    case 'latest':
      result = await service.pollAllLatest()
      break
    case 'historical':
      if (!params?.startDate || !params?.endDate) {
        return res.status(400).json({
          error: 'startDate and endDate are required for historical polling',
        })
      }
      result = await service.pollHistorical(
        new Date(params.startDate),
        new Date(params.endDate)
      )
      break
    case 'space':
      await service.fetchSpaceData()
      result = { message: 'Space data fetch initiated' }
      break
    default:
      return res.status(400).json({
        error: `Unknown poll type: ${type}`,
      })
  }

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    type,
    result,
  })
}))

// GET /api/integrations/sightings - Get API sightings with filtering
router.get('/sightings', asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    category,
    source,
    start_date,
    end_date,
  } = req.query

  logger.info('Fetching API sightings', {
    ip: req.ip,
    page,
    limit,
    category,
    source,
  })

  // Build query
  let query = supabase
    .from('api_sightings')
    .select('*', {
      count: 'exact',
    })
    .eq('category', category as string)
    .eq('source_name', source as string)
    .gte('sighting_date', start_date as string)
    .lte('sighting_date', end_date as string)
    .order('sighting_date', { ascending: false })
    .range(
      (Number(page) - 1) * Number(limit),
      Number(page) * Number(limit) - 1
    )

  const { data, error, count } = await query

  if (error) {
    logger.error('Failed to fetch API sightings:', error)
    return res.status(500).json({
      error: 'Failed to fetch sightings',
      details: error.message,
    })
  }

  res.json({
    status: 'ok',
    data: data || [],
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total: count || 0,
      totalPages: Math.ceil((count || 0) / Number(limit)),
    },
    timestamp: new Date().toISOString(),
  })
}))

// GET /api/integrations/recent - Get recent API sightings (last 24 hours)
router.get('/recent', asyncHandler(async (req, res) => {
  const { limit = 50 } = req.query

  logger.info('Fetching recent API sightings', { ip: req.ip, limit })

  const { data, error } = await supabase
    .from('api_sightings')
    .select('*')
    .gte('sighting_date', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    .order('sighting_date', { ascending: false })
    .limit(Number(limit))

  if (error) {
    logger.error('Failed to fetch recent API sightings:', error)
    return res.status(500).json({
      error: 'Failed to fetch recent sightings',
      details: error.message,
    })
  }

  res.json({
    status: 'ok',
    data: data || [],
    count: data?.length || 0,
    timestamp: new Date().toISOString(),
  })
}))

// GET /api/integrations/logs - Get crawler logs
router.get('/logs', asyncHandler(async (req, res) => {
  const { page = 1, limit = 50, source, status } = req.query

  logger.info('Fetching crawler logs', { ip: req.ip, page, limit, source, status })

  let query = supabase
    .from('crawler_logs')
    .select('*', {
      count: 'exact',
    })
    .eq('source_name', source as string)
    .eq('status', status as string)
    .order('created_at', { ascending: false })
    .range(
      (Number(page) - 1) * Number(limit),
      Number(page) * Number(limit) - 1
    )

  const { data, error, count } = await query

  if (error) {
    logger.error('Failed to fetch crawler logs:', error)
    return res.status(500).json({
      error: 'Failed to fetch logs',
      details: error.message,
    })
  }

  res.json({
    status: 'ok',
    data: data || [],
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total: count || 0,
      totalPages: Math.ceil((count || 0) / Number(limit)),
    },
    timestamp: new Date().toISOString(),
  })
}))

// DELETE /api/integrations/cleanup - Clean up old API sightings
router.delete('/cleanup', asyncHandler(async (req, res) => {
  const { daysToKeep = 30 } = req.body

  logger.info(`Cleaning up API sightings older than ${daysToKeep} days`, {
    ip: req.ip,
    daysToKeep,
  })

  const service = getAPIService()
  await service.cleanupOldData(Number(daysToKeep))

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    message: `Cleanup completed for data older than ${daysToKeep} days`,
  })
}))

export default router