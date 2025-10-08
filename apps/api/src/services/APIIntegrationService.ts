import { SpaceTrackAPI } from './api-integrations/SpaceTrackAPI'
import { CelesTrakAPI } from './api-integrations/CelesTrakAPI'
import { NASAFireballAPI } from './api-integrations/NASAFireballAPI'
import { OpenSkyAPI } from './api-integrations/OpenSkyAPI'
import { BaseAPIClient, APIData } from './api-integrations/BaseAPIClient'
import { supabase } from '../lib/supabase'
import { logger } from '../lib/logger'

// Check if Supabase is configured
const isSupabaseConfigured = () => {
  try {
    return supabase && typeof supabase.from === 'function'
  } catch {
    return false
  }
}

interface APIPollerConfig {
  spaceTrack?: {
    username: string
    password: string
  }
  openSky?: {
    username: string
    password: string
  }
  nasa?: {
    apiKey: string
  }
}

export class APIIntegrationService {
  private apis: BaseAPIClient[]
  private config: APIPollerConfig

  constructor(config: APIPollerConfig) {
    this.config = config
    this.apis = []

    // Initialize APIs based on provided configuration
    if (config.spaceTrack) {
      this.apis.push(new SpaceTrackAPI(config.spaceTrack))
    }

    this.apis.push(new CelesTrakAPI())

    if (config.nasa?.apiKey) {
      this.apis.push(new NASAFireballAPI(config.nasa.apiKey))
    }

    if (config.openSky) {
      this.apis.push(new OpenSkyAPI(config.openSky))
    } else {
      // Anonymous access with lower rate limits
      this.apis.push(new OpenSkyAPI())
    }
  }

  async pollAllLatest(): Promise<{ apiName: string; success: boolean; dataCount: number; error?: string }[]> {
    logger.info('Starting poll of all APIs for latest data')

    const results = await Promise.allSettled(
      this.apis.map(async (api) => {
        const apiName = api.constructor.name
        logger.info(`Polling ${apiName} for latest data`)

        try {
          const response = await api.fetchLatest()

          if (response.success && response.data.length > 0) {
            await this.processAndSave(response.data)
            logger.info(`${apiName}: Successfully processed ${response.data.length} records`)
            return { apiName, success: true, dataCount: response.data.length }
          } else {
            logger.warn(`${apiName}: No data received or fetch failed`)
            return {
              apiName,
              success: false,
              dataCount: 0,
              error: response.error || 'No data received'
            }
          }
        } catch (error) {
          logger.error(`${apiName}: Error during polling:`, error)
          return {
            apiName,
            success: false,
            dataCount: 0,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      })
    )

    return results.map(result =>
      result.status === 'fulfilled' ? result.value : {
        apiName: 'Unknown',
        success: false,
        dataCount: 0,
        error: 'Promise rejected'
      }
    )
  }

  async pollHistorical(startDate: Date, endDate: Date): Promise<{ apiName: string; success: boolean; dataCount: number; error?: string }[]> {
    logger.info(`Starting historical poll of all APIs from ${startDate.toISOString()} to ${endDate.toISOString()}`)

    const results = await Promise.allSettled(
      this.apis.map(async (api) => {
        const apiName = api.constructor.name
        logger.info(`Polling ${apiName} for historical data`)

        try {
          const response = await api.fetchHistorical(startDate, endDate)

          if (response.success && response.data.length > 0) {
            await this.processAndSave(response.data)
            logger.info(`${apiName}: Successfully processed ${response.data.length} historical records`)
            return { apiName, success: true, dataCount: response.data.length }
          } else {
            logger.warn(`${apiName}: No historical data received or fetch failed`)
            return {
              apiName,
              success: false,
              dataCount: 0,
              error: response.error || 'No data received'
            }
          }
        } catch (error) {
          logger.error(`${apiName}: Error during historical polling:`, error)
          return {
            apiName,
            success: false,
            dataCount: 0,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      })
    )

    return results.map(result =>
      result.status === 'fulfilled' ? result.value : {
        apiName: 'Unknown',
        success: false,
        dataCount: 0,
        error: 'Promise rejected'
      }
    )
  }

  private async processAndSave(data: APIData[]): Promise<void> {
    if (!isSupabaseConfigured()) {
      logger.warn('Supabase not configured - skipping data processing')
      return
    }

    const crypto = require('crypto')
    let processedCount = 0
    let skippedCount = 0

    for (const item of data) {
      try {
        // Generate hash for deduplication
        const hash = crypto
          .createHash('sha256')
          .update(`${item.date}${item.location.lat}${item.location.lng}${item.description}`)
          .digest('hex')

        // Check if already exists
        const { data: existing } = await supabase
          .from('api_sightings')
          .select('id')
          .eq('data_hash', hash)
          .single()

        if (existing) {
          skippedCount++
          continue
        }

        // Insert new sighting
        const { error } = await supabase
          .from('api_sightings')
          .insert({
            data_hash: hash,
            sighting_date: item.date,
            latitude: item.location.lat,
            longitude: item.location.lng,
            location_text: item.location.text,
            title: item.title,
            description: item.description,
            category: item.category,
            source_name: item.source.name,
            source_url: item.source.url,
            metadata: item.metadata,
            created_at: new Date().toISOString(),
          })

        if (error) {
          logger.error('Failed to save sighting to database:', error)
        } else {
          processedCount++
        }
      } catch (error) {
        logger.error('Error processing individual sighting:', error)
      }
    }

    logger.info(`Data processing complete: ${processedCount} new records, ${skippedCount} duplicates skipped`)
  }

  async getAPIStatus(): Promise<{ apiName: string; status: 'healthy' | 'error'; lastUpdate?: Date; error?: string }[]> {
    const statuses = await Promise.allSettled(
      this.apis.map(async (api) => {
        const apiName = api.constructor.name

        try {
          const response = await api.fetchLatest()
          return {
            apiName,
            status: response.success ? 'healthy' : 'error',
            lastUpdate: response.success && response.data.length > 0 ? new Date() : undefined,
            error: response.error,
          }
        } catch (error) {
          return {
            apiName,
            status: 'error' as const,
            error: error instanceof Error ? error.message : 'Unknown error',
          }
        }
      })
    )

    return statuses.map(status =>
      status.status === 'fulfilled' ? status.value : {
        apiName: 'Unknown',
        status: 'error' as const,
        error: 'Status check failed'
      }
    )
  }

  async getStats(): Promise<{
    totalRecords: number
    recordsByAPI: Record<string, number>
    recordsByCategory: Record<string, number>
    lastUpdate: Date | null
  }> {
    if (!isSupabaseConfigured()) {
      logger.warn('Supabase not configured - returning empty stats')
      return {
        totalRecords: 0,
        recordsByAPI: {},
        recordsByCategory: {},
        lastUpdate: null,
      }
    }

    try {
      const { data: records, error } = await supabase
        .from('api_sightings')
        .select('source_name, category, created_at')

      if (error) {
        throw error
      }

      const recordsByAPI: Record<string, number> = {}
      const recordsByCategory: Record<string, number> = {}
      let lastUpdate: Date | null = null

      for (const record of records || []) {
        recordsByAPI[record.source_name] = (recordsByAPI[record.source_name] || 0) + 1
        recordsByCategory[record.category] = (recordsByCategory[record.category] || 0) + 1

        const recordDate = new Date(record.created_at)
        if (!lastUpdate || recordDate > lastUpdate) {
          lastUpdate = recordDate
        }
      }

      return {
        totalRecords: records?.length || 0,
        recordsByAPI,
        recordsByCategory,
        lastUpdate,
      }
    } catch (error) {
      logger.error('Failed to fetch API stats:', error)
      return {
        totalRecords: 0,
        recordsByAPI: {},
        recordsByCategory: {},
        lastUpdate: null,
      }
    }
  }

  // Additional specialized fetching methods
  async fetchSpaceData(): Promise<void> {
    logger.info('Fetching specialized space data')

    const celesTrak = this.apis.find(api => api instanceof CelesTrakAPI) as CelesTrakAPI
    const nasaAPI = this.apis.find(api => api instanceof NASAFireballAPI) as NASAFireballAPI

    if (celesTrak) {
      try {
        const soctratesData = await celesTrak.getSOCCRATESData()
        if (soctratesData.length > 0) {
          await this.processAndSave(soctratesData)
          logger.info(`Processed ${soctratesData.length} SOCCRATES conjunction events`)
        }
      } catch (error) {
        logger.error('Failed to fetch SOCCRATES data:', error)
      }
    }

    if (nasaAPI) {
      try {
        const neoData = await nasaAPI.fetchNEOs()
        if (neoData.length > 0) {
          await this.processAndSave(neoData)
          logger.info(`Processed ${neoData.length} Near-Earth Objects`)
        }

        const donkiData = await nasaAPI.fetchDONKIEvents()
        if (donkiData.length > 0) {
          await this.processAndSave(donkiData)
          logger.info(`Processed ${donkiData.length} solar flare events`)
        }
      } catch (error) {
        logger.error('Failed to fetch NASA specialized data:', error)
      }
    }
  }

  async cleanupOldData(daysToKeep: number = 30): Promise<void> {
    if (!isSupabaseConfigured()) {
      logger.warn('Supabase not configured - skipping cleanup')
      return
    }

    try {
      logger.info(`Cleaning up API sightings older than ${daysToKeep} days`)

      const cutoffDate = new Date()
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep)

      const { error } = await supabase
        .from('api_sightings')
        .delete()
        .lt('created_at', cutoffDate.toISOString())

      if (error) {
        throw error
      }

      logger.info(`Successfully cleaned up API sightings older than ${daysToKeep} days`)
    } catch (error) {
      logger.error('Failed to cleanup old API sightings:', error)
    }
  }
}