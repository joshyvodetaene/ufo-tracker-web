import { Router } from 'express'
import { asyncHandler } from '../middleware/errorHandler'
import { logger } from '../lib/logger'
import { getCrawlerWorker } from '../workers/crawler.worker'
import { CrawlerWorker } from '../workers/crawler.worker'

const router = Router()
let crawlerWorker: CrawlerWorker | null = null

// Initialize crawler worker when Redis is available
function initCrawlerWorker(redisConnection: any): CrawlerWorker {
  if (!crawlerWorker) {
    try {
      crawlerWorker = getCrawlerWorker(redisConnection)
    } catch (error) {
      logger.error('Failed to initialize crawler worker:', error)
    }
  }
  return crawlerWorker
}

// GET /api/v1/crawler/status - Get crawler and scraper status
router.get('/status', asyncHandler(async (req, res) => {
  logger.info('Fetching crawler status', { ip: req.ip })

  if (!crawlerWorker) {
    return res.status(503).json({
      status: 'error',
      message: 'Crawler worker not initialized',
      initialized: false,
    })
  }

  try {
    const [jobStats, scraperStatus] = await Promise.all([
      crawlerWorker.getJobStats(),
      crawlerWorker.getScraperStatus(),
    ])

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      initialized: true,
      queue: jobStats,
      scrapers: scraperStatus,
    })
  } catch (error) {
    logger.error('Failed to get crawler status:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch crawler status',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// POST /api/v1/crawler/scrape - Manually trigger scraping
router.post('/scrape', asyncHandler(async (req, res) => {
  const { type = 'all', params } = req.body

  logger.info(`Manual crawler scrape triggered: ${type}`, { ip: req.ip, params })

  if (!crawlerWorker) {
    return res.status(503).json({
      status: 'error',
      message: 'Crawler worker not available',
    })
  }

  try {
    await crawlerWorker.addManualJob(type, params)

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      message: `Crawler job '${type}' added to queue`,
      type,
      params,
    })
  } catch (error) {
    logger.error('Failed to add manual crawler job:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to add crawler job',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// GET /api/v1/crawler/logs - Get crawler logs
router.get('/logs', asyncHandler(async (req, res) => {
  const { page = 1, limit = 50, source, status } = req.query

  logger.info('Fetching crawler logs', { ip: req.ip, page, limit, source, status })

  try {
    // Fetch from crawler_logs table
    const supabase = require('../lib/supabase').supabase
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
      throw error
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
  } catch (error) {
    logger.error('Failed to fetch crawler logs:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch logs',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// GET /api/v1/crawler/health - Get detailed health check for all scrapers
router.get('/health', asyncHandler(async (req, res) => {
  logger.info('Fetching crawler health check', { ip: req.ip })

  if (!crawlerWorker) {
    return res.status(503).json({
      status: 'error',
      message: 'Crawler worker not initialized',
      healthy: false,
    })
  }

  try {
    const scraperStatus = await crawlerWorker.getScraperStatus()
    const jobStats = await crawlerWorker.getJobStats()

    const healthyScrapers = scraperStatus.filter(s => s.status === 'healthy').length
    const totalScrapers = scraperStatus.length

    const overallHealth = totalScrapers === 0 ? 'error' :
                          healthyScrapers === totalScrapers ? 'healthy' : 'partial'

    res.json({
      status: overallHealth,
      timestamp: new Date().toISOString(),
      scrapers: scraperStatus,
      queue: jobStats,
      summary: {
        total: totalScrapers,
        healthy: healthyScrapers,
        unhealthy: totalScrapers - healthyScrapers,
      },
    })
  } catch (error) {
    logger.error('Failed to fetch crawler health:', error)
    res.status(500).json({
      status: 'error',
      message: 'Health check failed',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// POST /api/v1/crawler/pause - Pause the crawler worker
router.post('/pause', asyncHandler(async (req, res) => {
  logger.info('Pausing crawler worker', { ip: req.ip })

  if (!crawlerWorker) {
    return res.status(503).json({
      status: 'error',
      message: 'Crawler worker not available',
    })
  }

  try {
    await crawlerWorker.pauseWorker()

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      message: 'Crawler worker paused',
    })
  } catch (error) {
    logger.error('Failed to pause crawler worker:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to pause crawler',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// POST /api/v1/crawler/resume - Resume the crawler worker
router.post('/resume', asyncHandler(async (req, res) => {
  logger.info('Resuming crawler worker', { ip: req.ip })

  if (!crawlerWorker) {
    return res.status(503).json({
      status: 'error',
      message: 'Crawler worker not available',
    })
  }

  try {
    await crawlerWorker.resumeWorker()

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      message: 'Crawler worker resumed',
    })
  } catch (error) {
    logger.error('Failed to resume crawler worker:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to resume crawler',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// GET /api/v1/crawler/statistics - Get crawler statistics
router.get('/statistics', asyncHandler(async (req, res) => {
  logger.info('Fetching crawler statistics', { ip: req.ip })

  try {
    const supabase = require('../lib/supabase').supabase

    // Get statistics from crawler_logs
    const { data: logs, error: logsError } = await supabase
      .from('crawler_logs')
      .select('source_name, status, items_found, items_added, execution_time_ms, created_at')
      .order('created_at', { ascending: false })
      .limit(1000) // Last 1000 logs

    if (logsError) {
      throw logsError
    }

    // Get statistics from API sightings for crawler data
    const { data: sightings, error: sightingsError } = await supabase
      .from('api_sightings')
      .select('source_name, category, created_at')
      .eq('source_type', 'crawler')
      .order('created_at', { ascending: false })
      .limit(1000)

    if (sightingsError) {
      throw sightingsError
    }

    // Process statistics
    const stats = {
      totalRuns: logs?.length || 0,
      successfulRuns: logs?.filter(log => log.status === 'success').length || 0,
      failedRuns: logs?.filter(log => log.status === 'error').length || 0,
      totalItemsFound: logs?.reduce((sum, log) => sum + log.items_found, 0) || 0,
      totalItemsAdded: logs?.reduce((sum, log) => sum + log.items_added, 0) || 0,
      averageExecutionTime: logs?.length > 0
        ? Math.round(logs.reduce((sum, log) => sum + log.execution_time_ms, 0) / logs.length)
        : 0,
      scrapersBySuccess: {} as Record<string, { success: number; error: number; partial: number }>,
      categories: {} as Record<string, number>,
      lastRun: logs?.[0]?.created_at || null,
    }

    // Calculate success rates by scraper
    if (logs) {
      for (const log of logs) {
        if (!stats.scrapersBySuccess[log.source_name]) {
          stats.scrapersBySuccess[log.source_name] = { success: 0, error: 0, partial: 0 }
        }
        stats.scrapersBySuccess[log.source_name][log.status]++
      }
    }

    // Count categories
    if (sightings) {
      for (const sighting of sightings) {
        stats.categories[sighting.category] = (stats.categories[sighting.category] || 0) + 1
      }
    }

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      statistics: stats,
    })
  } catch (error) {
    logger.error('Failed to fetch crawler statistics:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch statistics',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}))

// POST /api/v1/crawler/start-sightings - Real data collection endpoint
router.post('/start-sightings', asyncHandler(async (req, res) => {
  logger.info('Start sightings data collection triggered', { ip: req.ip })

  try {
    const { limit = 10 } = req.body
    const { directScraper } = await import('../services/direct-scraper/DirectScraper')

    logger.info('Starting direct web scraping', { limit })

    // Start real web scraping
    const results = await directScraper.scrapeLatestReports(limit)

    const totalSightings = results.reduce((sum, result) => sum + result.sightings.length, 0)
    const successfulSources = results.filter(r => r.success).length

    // Also trigger traditional crawler if available
    let crawlerResult = null
    if (crawlerWorker) {
      try {
        await crawlerWorker.addManualJob('general', {})
        crawlerResult = {
          service: 'webcrawler',
          status: 'success',
          message: 'Traditional crawler job added to queue'
        }
      } catch (error) {
        crawlerResult = {
          service: 'webcrawler',
          status: 'error',
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }
    }

    res.json({
      status: 'ok',
      message: 'Real data collection completed successfully',
      timestamp: new Date().toISOString(),
      results: {
        directScraper: {
          sourcesProcessed: results.length,
          successfulSources,
          totalSightingsFound: totalSightings,
          sources: results
        },
        traditionalCrawler: crawlerResult
      },
      summary: {
        totalSources: results.length,
        successfulSources,
        totalSightings: totalSightings,
        newSightingsAdded: results.reduce((sum, r) => sum + (r.saved || 0), 0)
      },
      nextSteps: [
        `${totalSightings} sightings have been processed`,
        'Check the sightings API to view new data',
        'Sightings are now available on the map'
      ]
    })
  } catch (error) {
    logger.error('Failed to start data collection:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to start data collection',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}))

// GET /api/v1/crawler/sources - Get data source status
router.get('/sources', asyncHandler(async (req, res) => {
  logger.info('Fetching data sources status', { ip: req.ip })

  try {
    const { directScraper } = await import('../services/direct-scraper/DirectScraper')
    const sources = await directScraper.getSourceStatus()

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      sources,
      traditionalCrawler: {
        available: !!crawlerWorker,
        status: crawlerWorker ? 'ready' : 'Redis not configured'
      }
    })
  } catch (error) {
    logger.error('Failed to fetch sources status:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to fetch sources status',
      timestamp: new Date().toISOString()
    })
  }
}))

// POST /api/v1/crawler/add-sample-data - Add sample sighting data for testing
router.post('/add-sample-data', asyncHandler(async (req, res) => {
  logger.info('Adding sample sighting data', { ip: req.ip })

  try {
    const { SightingsService } = await import('../lib/supabase')

    const sampleSightings = [
      {
        datetime: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), // 2 days ago
        location: { lat: 40.7128, lng: -74.0060 }, // New York
        address: "New York City, NY",
        shape: "triangle",
        duration: "10 minutes",
        description: "Three lights in triangular formation moving silently over Manhattan.",
        witness_name: "Anonymous",
        tier: "tier2",
        review_status: "approved"
      },
      {
        datetime: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(), // 5 days ago
        location: { lat: 51.5074, lng: -0.1278 }, // London
        address: "London, UK",
        shape: "sphere",
        duration: "3 minutes",
        description: "Bright orange sphere hovering over Thames River.",
        witness_name: "British Observer",
        tier: "tier1",
        review_status: "approved"
      },
      {
        datetime: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days ago
        location: { lat: 35.6762, lng: 139.6503 }, // Tokyo
        address: "Tokyo, Japan",
        shape: "disc",
        duration: "15 minutes",
        description: "Metallic disc observed moving erratically in the sky.",
        witness_name: "Tokyo Resident",
        tier: "tier3",
        review_status: "pending"
      },
      {
        datetime: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(), // 1 day ago
        location: { lat: -33.8688, lng: 151.2093 }, // Sydney
        address: "Sydney, Australia",
        shape: "light",
        duration: "2 minutes",
        description: "Fast-moving light that changed direction instantly.",
        witness_name: "Australian Witness",
        tier: "tier2",
        review_status: "approved"
      },
      {
        datetime: new Date().toISOString(), // Now
        location: { lat: 37.7749, lng: -122.4194 }, // San Francisco
        address: "San Francisco, CA",
        shape: "oval",
        duration: "8 minutes",
        description: "Large oval-shaped object with pulsating lights.",
        witness_name: "California Observer",
        tier: "tier1",
        review_status: "approved"
      }
    ]

    const createdSightings = []
    for (const sighting of sampleSightings) {
      try {
        const created = await SightingsService.createSighting(sighting)
        createdSightings.push(created)
      } catch (error) {
        logger.warn('Failed to create sample sighting:', error)
      }
    }

    res.json({
      status: 'ok',
      message: 'Sample sighting data added successfully',
      timestamp: new Date().toISOString(),
      created: createdSightings.length,
      sightings: createdSightings
    })
  } catch (error) {
    logger.error('Failed to add sample data:', error)
    res.status(500).json({
      status: 'error',
      message: 'Failed to add sample data',
      timestamp: new Date().toISOString()
    })
  }
}))

// Initialize worker function
export function initializeCrawlerWorker(redisConnection: any): void {
  if (redisConnection) {
    crawlerWorker = initCrawlerWorker(redisConnection)
    logger.info('Crawler worker initialized')
  } else {
    logger.warn('Redis connection not available - crawler worker not initialized')
  }
}

// Get worker instance
export function getCrawlerWorkerInstance(): CrawlerWorker | null {
  return crawlerWorker
}

export default router