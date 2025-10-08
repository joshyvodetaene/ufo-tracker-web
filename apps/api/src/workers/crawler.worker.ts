import { Queue, Worker, Job } from 'bullmq'
import { NUFORCScraper } from '../services/crawler/NUFORCScraper'
import { UAPWatchersScraper } from '../services/crawler/UAPWatchersScraper'
import { RedditScraper } from '../services/crawler/RedditScraper'
import { logger } from '../lib/logger'
import { BaseScraper, ScrapingResult } from '../services/crawler/BaseScraper'

interface CrawlerJob {
  type: 'nuforc' | 'uap-watchers' | 'reddit' | 'all'
  params?: {
    startDate?: Date
    endDate?: Date
  }
}

interface CrawlerLog {
  source_name: string
  status: 'success' | 'error' | 'partial'
  items_found: number
  items_added: number
  error_message?: string
  execution_time_ms: number
}

export class CrawlerWorker {
  private queue: Queue
  private worker: Worker
  private scrapers: Map<string, BaseScraper>

  constructor(redisConnection: any) {
    this.queue = new Queue('crawler-jobs', {
      connection: redisConnection,
      defaultJobOptions: {
        removeOnComplete: 50,
        removeOnFail: 20,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 10000, // Start with 10 seconds
        },
      },
    })

    // Initialize scrapers
    this.scrapers = new Map([
      ['nuforc', new NUFORCScraper()],
      ['uap-watchers', new UAPWatchersScraper()],
      ['reddit', new RedditScraper()],
    ])

    this.worker = new Worker(
      'crawler-jobs',
      async (job: Job<CrawlerJob>) => {
        return this.processJob(job)
      },
      {
        connection: redisConnection,
        concurrency: 1, // Only run one crawl job at a time to be respectful to websites
      }
    )

    this.setupEventHandlers()
    this.scheduleJobs()
  }

  private async processJob(job: Job<CrawlerJob>): Promise<any> {
    const startTime = Date.now()
    const jobType = job.data.type

    logger.info(`Processing crawler job: ${jobType}`, { jobId: job.id })

    try {
      let results: any[] = []

      switch (jobType) {
        case 'nuforc':
          results = await this.runScraper('nuforc', job.data.params)
          break
        case 'uap-watchers':
          results = await this.runScraper('uap-watchers', job.data.params)
          break
        case 'reddit':
          results = await this.runScraper('reddit', job.data.params)
          break
        case 'all':
          results = await this.runAllScrapers(job.data.params)
          break
        default:
          throw new Error(`Unknown job type: ${jobType}`)
      }

      const executionTime = Date.now() - startTime

      // Log overall job completion
      await this.logJobResult(`Crawler - ${jobType}`, {
        status: results.every(r => r.success) ? 'success' : 'partial',
        items_found: results.reduce((sum, r) => sum + r.itemCount, 0),
        items_added: results.reduce((sum, r) => sum + (r.newItems || 0), 0),
        execution_time_ms: executionTime,
      })

      logger.info(`Successfully completed ${jobType} crawler job`, {
        jobId: job.id,
        executionTime,
        results: results.length,
        totalItems: results.reduce((sum, r) => sum + r.itemCount, 0)
      })

      return {
        success: true,
        jobType,
        results,
        executionTime,
        totalItems: results.reduce((sum, r) => sum + r.itemCount, 0),
        totalNewItems: results.reduce((sum, r) => sum + (r.newItems || 0), 0)
      }
    } catch (error) {
      const executionTime = Date.now() - startTime

      // Log job failure
      await this.logJobResult(`Crawler - ${jobType}`, {
        status: 'error',
        items_found: 0,
        items_added: 0,
        error_message: error instanceof Error ? error.message : 'Unknown error',
        execution_time_ms: executionTime,
      })

      logger.error(`Failed to process ${jobType} crawler job:`, {
        jobId: job.id,
        error,
        executionTime,
      })

      throw error
    }
  }

  private async runScraper(scraperName: string, params?: any): Promise<any[]> {
    const scraper = this.scrapers.get(scraperName)
    if (!scraper) {
      throw new Error(`Scraper ${scraperName} not found`)
    }

    logger.info(`Running scraper: ${scraperName}`)

    try {
      let result: ScrapingResult

      if (params?.startDate && params?.endDate) {
        // Use date range scraping if supported
        if (scraperName === 'nuforc' || scraperName === 'reddit') {
          result = await (scraper as any).scrapeByDateRange(
            new Date(params.startDate),
            new Date(params.endDate)
          )
        } else {
          // Fallback to regular scraping for scrapers that don't support date ranges
          result = await scraper.scrape()
        }
      } else {
        result = await scraper.scrape()
      }

      const newItems = await this.countNewItems(scraperName)

      return [{
        scraperName,
        success: result.success,
        itemCount: result.itemCount,
        newItems,
        executionTime: result.executionTime,
        error: result.error
      }]
    } catch (error) {
      logger.error(`Scraper ${scraperName} failed:`, error)
      return [{
        scraperName,
        success: false,
        itemCount: 0,
        newItems: 0,
        executionTime: 0,
        error: error instanceof Error ? error.message : 'Unknown error'
      }]
    }
  }

  private async runAllScrapers(params?: any): Promise<any[]> {
    logger.info('Running all scrapers')
    const results: any[] = []

    // Run scrapers sequentially to be respectful to websites
    for (const [scraperName] of this.scrapers) {
      try {
        const scraperResults = await this.runScraper(scraperName, params)
        results.push(...scraperResults)

        // Add delay between scrapers
        await this.sleep(5000) // 5 seconds between scrapers
      } catch (error) {
        logger.error(`Failed to run scraper ${scraperName}:`, error)
        results.push({
          scraperName,
          success: false,
          itemCount: 0,
          newItems: 0,
          executionTime: 0,
          error: error instanceof Error ? error.message : 'Unknown error'
        })
      }
    }

    return results
  }

  private async countNewItems(scraperName: string): Promise<number> {
    try {
      // This is a simplified way to count new items
      // In a real implementation, you might want to track this more precisely
      const now = new Date()
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)

      // Count items added in the last hour for this scraper
      const { count } = await fetch(`http://localhost:3001/api/v1/integrations/stats`)
        .then(res => res.json())
        .then(data => {
          if (data.recordsByAPI && data.recordsByAPI[scraperName]) {
            return { count: data.recordsByAPI[scraperName] }
          }
          return { count: 0 }
        })
        .catch(() => ({ count: 0 }))

      return count
    } catch (error) {
      logger.warn(`Failed to count new items for ${scraperName}:`, error)
      return 0
    }
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  private async logJobResult(jobType: string, result: Omit<CrawlerLog, 'source_name'>): Promise<void> {
    // This would normally log to the database, but for now we'll just log to the console
    logger.info(`Crawler job result for ${jobType}:`, result)
  }

  private scheduleJobs(): void {
    // NUFORC scraping - every 30 minutes
    this.queue.add(
      'crawl-nuforc',
      { type: 'nuforc' },
      {
        repeat: { pattern: '*/30 * * * *' },
        jobId: 'nuforc-crawler',
      }
    )

    // Reddit scraping - every 15 minutes
    this.queue.add(
      'crawl-reddit',
      { type: 'reddit' },
      {
        repeat: { pattern: '*/15 * * * *' },
        jobId: 'reddit-crawler',
      }
    )

    // UAP Watchers scraping - every 2 hours (Puppeteer is resource intensive)
    this.queue.add(
      'crawl-uap-watchers',
      { type: 'uap-watchers' },
      {
        repeat: { pattern: '0 */2 * * *' },
        jobId: 'uap-watchers-crawler',
      }
    )

    // Full crawl of all scrapers - every 6 hours
    this.queue.add(
      'crawl-all',
      { type: 'all' },
      {
        repeat: { pattern: '0 */6 * * *' },
        jobId: 'all-crawlers',
      }
    )

    logger.info('Scheduled crawler jobs')
  }

  private setupEventHandlers(): void {
    this.worker.on('completed', (job: Job) => {
      logger.info('Crawler job completed', {
        jobId: job.id,
        jobType: job.data.type,
      })
    })

    this.worker.on('failed', (job: Job | undefined, err: Error) => {
      logger.error('Crawler job failed', {
        jobId: job?.id,
        jobType: job?.data.type,
        error: err.message,
      })
    })

    this.worker.on('error', (err: Error) => {
      logger.error('Crawler worker error:', err)
    })

    this.queue.on('error', (err: Error) => {
      logger.error('Crawler queue error:', err)
    })
  }

  async addManualJob(type: CrawlerJob['type'], params?: CrawlerJob['params']): Promise<void> {
    await this.queue.add(
      `manual-${type}`,
      { type, params },
      {
        attempts: 1,
        removeOnComplete: 10,
        removeOnFail: 5,
      }
    )

    logger.info(`Added manual ${type} crawler job to queue`)
  }

  async getJobStats(): Promise<{
    waiting: number
    active: number
    completed: number
    failed: number
    delayed: number
  }> {
    const waiting = await this.queue.getWaiting()
    const active = await this.queue.getActive()
    const completed = await this.queue.getCompleted()
    const failed = await this.queue.getFailed()
    const delayed = await this.queue.getDelayed()

    return {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
    }
  }

  async pauseWorker(): Promise<void> {
    await this.worker.pause()
    logger.info('Crawler worker paused')
  }

  async resumeWorker(): Promise<void> {
    await this.worker.resume()
    logger.info('Crawler worker resumed')
  }

  async getScraperStatus(): Promise<{ scraperName: string; status: string; lastCheck?: Date; error?: string }[]> {
    const statuses = await Promise.allSettled(
      Array.from(this.scrapers.entries()).map(async ([name, scraper]) => {
        try {
          const health = await scraper.healthCheck()
          return {
            scraperName: name,
            status: health.status,
            lastCheck: new Date(),
            error: health.error,
          }
        } catch (error) {
          return {
            scraperName: name,
            status: 'error',
            error: error instanceof Error ? error.message : 'Unknown error',
          }
        }
      })
    )

    return statuses.map(status =>
      status.status === 'fulfilled' ? status.value : {
        scraperName: 'unknown',
        status: 'error',
        error: 'Status check failed'
      }
    )
  }

  async close(): Promise<void> {
    await this.worker.close()
    await this.queue.close()
    logger.info('Crawler worker and queue closed')
  }
}

// Singleton instance for the application
let crawlerWorker: CrawlerWorker | null = null

export function getCrawlerWorker(redisConnection: any): CrawlerWorker {
  if (!crawlerWorker) {
    crawlerWorker = new CrawlerWorker(redisConnection)
  }
  return crawlerWorker
}

export async function startCrawler(redisConnection: any): Promise<CrawlerWorker> {
  logger.info('Starting crawler worker...')
  const worker = getCrawlerWorker(redisConnection)

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    logger.info('SIGTERM received, shutting down crawler worker...')
    await worker.close()
    process.exit(0)
  })

  process.on('SIGINT', async () => {
    logger.info('SIGINT received, shutting down crawler worker...')
    await worker.close()
    process.exit(0)
  })

  logger.info('Crawler worker started successfully')
  return worker
}