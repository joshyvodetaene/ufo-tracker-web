import { Queue, Worker, Job } from 'bullmq'
import { APIIntegrationService } from '../services/APIIntegrationService'
import { logger } from '../lib/logger'
import { supabase } from '../lib/supabase'

interface APIPollerJob {
  type: 'latest' | 'historical' | 'space' | 'cleanup'
  params?: {
    startDate?: Date
    endDate?: Date
    daysToKeep?: number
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

export class APIPollerWorker {
  private queue: Queue
  private worker: Worker
  private apiService: APIIntegrationService

  constructor(redisConnection: any, apiConfig: any) {
    this.queue = new Queue('api-poller', {
      connection: redisConnection,
      defaultJobOptions: {
        removeOnComplete: 50,
        removeOnFail: 20,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      },
    })

    this.apiService = new APIIntegrationService(apiConfig)

    this.worker = new Worker(
      'api-poller',
      async (job: Job<APIPollerJob>) => {
        return this.processJob(job)
      },
      {
        connection: redisConnection,
        concurrency: 2,
      }
    )

    this.setupEventHandlers()
    this.scheduleJobs()
  }

  private async processJob(job: Job<APIPollerJob>): Promise<any> {
    const startTime = Date.now()
    const jobType = job.data.type

    logger.info(`Processing API poller job: ${jobType}`, { jobId: job.id })

    try {
      let result: any

      switch (jobType) {
        case 'latest':
          result = await this.processLatestData()
          break
        case 'historical':
          result = await this.processHistoricalData(job.data.params)
          break
        case 'space':
          result = await this.processSpaceData()
          break
        case 'cleanup':
          result = await this.processCleanup(job.data.params)
          break
        default:
          throw new Error(`Unknown job type: ${jobType}`)
      }

      const executionTime = Date.now() - startTime

      // Log the job completion
      await this.logJobResult(jobType, {
        status: 'success',
        items_found: result.totalItems || 0,
        items_added: result.newItems || 0,
        execution_time_ms: executionTime,
      })

      logger.info(`Successfully completed ${jobType} job`, {
        jobId: job.id,
        executionTime,
        result,
      })

      return result
    } catch (error) {
      const executionTime = Date.now() - startTime

      // Log the job failure
      await this.logJobResult(jobType, {
        status: 'error',
        items_found: 0,
        items_added: 0,
        error_message: error instanceof Error ? error.message : 'Unknown error',
        execution_time_ms: executionTime,
      })

      logger.error(`Failed to process ${jobType} job:`, {
        jobId: job.id,
        error,
        executionTime,
      })

      throw error
    }
  }

  private async processLatestData(): Promise<{ totalItems: number; newItems: number }> {
    const results = await this.apiService.pollAllLatest()

    let totalItems = 0
    let newItems = 0

    for (const result of results) {
      if (result.success) {
        totalItems += result.dataCount
        newItems += result.dataCount // Assuming all returned items are new (deduplication handled in service)
      }
    }

    return { totalItems, newItems }
  }

  private async processHistoricalData(params?: { startDate?: Date; endDate?: Date }): Promise<{ totalItems: number; newItems: number }> {
    const defaultParams = {
      startDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // 7 days ago
      endDate: new Date(),
    }

    const { startDate, endDate } = { ...defaultParams, ...params }

    const results = await this.apiService.pollHistorical(startDate, endDate)

    let totalItems = 0
    let newItems = 0

    for (const result of results) {
      if (result.success) {
        totalItems += result.dataCount
        newItems += result.dataCount
      }
    }

    return { totalItems, newItems }
  }

  private async processSpaceData(): Promise<{ totalItems: number; newItems: number }> {
    await this.apiService.fetchSpaceData()

    // Return placeholder values since we don't get exact counts from this method
    return { totalItems: 1, newItems: 1 }
  }

  private async processCleanup(params?: { daysToKeep?: number }): Promise<{ deletedCount: number }> {
    const daysToKeep = params?.daysToKeep || 30

    // Count records before cleanup
    const { count: beforeCount } = await supabase
      .from('api_sightings')
      .select('*', { count: 'exact', head: true })

    await this.apiService.cleanupOldData(daysToKeep)

    // Count records after cleanup
    const { count: afterCount } = await supabase
      .from('api_sightings')
      .select('*', { count: 'exact', head: true })

    const deletedCount = (beforeCount || 0) - (afterCount || 0)

    return { deletedCount }
  }

  private async logJobResult(jobType: string, result: Omit<CrawlerLog, 'source_name'>): Promise<void> {
    try {
      await supabase
        .from('crawler_logs')
        .insert({
          source_name: `API Poller - ${jobType}`,
          status: result.status,
          items_found: result.items_found,
          items_added: result.items_added,
          error_message: result.error_message,
          execution_time_ms: result.execution_time_ms,
          created_at: new Date().toISOString(),
        })
    } catch (error) {
      logger.error('Failed to log job result:', error)
    }
  }

  private scheduleJobs(): void {
    // Latest data polling - every 15 minutes
    this.queue.add(
      'poll-latest',
      { type: 'latest' },
      {
        repeat: { pattern: '*/15 * * * *' },
        jobId: 'latest-poller',
      }
    )

    // Space data polling - every hour
    this.queue.add(
      'poll-space',
      { type: 'space' },
      {
        repeat: { pattern: '0 * * * *' },
        jobId: 'space-poller',
      }
    )

    // Historical data polling - every 6 hours
    this.queue.add(
      'poll-historical',
      {
        type: 'historical',
        params: {
          startDate: new Date(Date.now() - 6 * 60 * 60 * 1000), // 6 hours ago
          endDate: new Date(),
        },
      },
      {
        repeat: { pattern: '0 */6 * * *' },
        jobId: 'historical-poller',
      }
    )

    // Cleanup job - daily at 2 AM
    this.queue.add(
      'cleanup',
      {
        type: 'cleanup',
        params: {
          daysToKeep: 30,
        },
      },
      {
        repeat: { pattern: '0 2 * * *' },
        jobId: 'cleanup-job',
      }
    )

    logger.info('Scheduled API poller jobs')
  }

  private setupEventHandlers(): void {
    this.worker.on('completed', (job: Job) => {
      logger.info(`API poller job completed`, {
        jobId: job.id,
        jobType: job.data.type,
      })
    })

    this.worker.on('failed', (job: Job | undefined, err: Error) => {
      logger.error(`API poller job failed`, {
        jobId: job?.id,
        jobType: job?.data.type,
        error: err.message,
      })
    })

    this.worker.on('error', (err: Error) => {
      logger.error('API poller worker error:', err)
    })

    this.queue.on('error', (err: Error) => {
      logger.error('API poller queue error:', err)
    })
  }

  async addManualJob(type: APIPollerJob['type'], params?: APIPollerJob['params']): Promise<void> {
    await this.queue.add(
      `manual-${type}`,
      { type, params },
      {
        attempts: 1,
        removeOnComplete: 10,
        removeOnFail: 5,
      }
    )

    logger.info(`Added manual ${type} job to queue`)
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
    logger.info('API poller worker paused')
  }

  async resumeWorker(): Promise<void> {
    await this.worker.resume()
    logger.info('API poller worker resumed')
  }

  async close(): Promise<void> {
    await this.worker.close()
    await this.queue.close()
    logger.info('API poller worker and queue closed')
  }
}

// Singleton instance for the application
let apiPollerWorker: APIPollerWorker | null = null

export function getAPIPollerWorker(redisConnection: any, apiConfig: any): APIPollerWorker {
  if (!apiPollerWorker) {
    apiPollerWorker = new APIPollerWorker(redisConnection, apiConfig)
  }
  return apiPollerWorker
}

export async function startAPIPoller(redisConnection: any, apiConfig: any): Promise<APIPollerWorker> {
  logger.info('Starting API poller worker...')
  const worker = getAPIPollerWorker(redisConnection, apiConfig)

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    logger.info('SIGTERM received, shutting down API poller worker...')
    await worker.close()
    process.exit(0)
  })

  process.on('SIGINT', async () => {
    logger.info('SIGINT received, shutting down API poller worker...')
    await worker.close()
    process.exit(0)
  })

  logger.info('API poller worker started successfully')
  return worker
}