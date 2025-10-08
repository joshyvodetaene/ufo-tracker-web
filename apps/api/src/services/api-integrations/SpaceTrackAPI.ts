import { BaseAPIClient, APIResponse, APIData } from './BaseAPIClient'
import { logger } from '../../lib/logger'

interface SpaceTrackAuth {
  username: string
  password: string
}

interface SatelliteData {
  OBJECT_ID: string
  OBJECT_NAME: string
  EPOCH: string
  MEAN_MOTION: number
  ECCENTRICITY: number
  INCLINATION: number
  RA_OF_ASC_NODE: number
  ARG_OF_PERICENTER: number
  MEAN_ANOMALY: number
  BSTAR: number
  MEAN_MOTION_DOT: number
  REV_AT_EPOCH: number
}

interface DecayData {
  RCS_SIZE: string
  COUNTRY: string
  RLAUNCH: string
  LAUNCH_SITE: string
  DECAY_DATE: string
}

export class SpaceTrackAPI extends BaseAPIClient {
  private auth: SpaceTrackAuth
  private authCookie?: string

  constructor(config: SpaceTrackAuth) {
    super({
      baseUrl: 'https://www.space-track.org',
      requestsPerMinute: 30,
      requestsPerHour: 1000,
    })
    this.auth = config
  }

  protected getSourceName(): string {
    return 'Space-Track.org'
  }

  private async authenticate(): Promise<void> {
    try {
      const formData = new FormData()
      formData.append('identity', this.auth.username)
      formData.append('password', this.auth.password)

      const response = await fetch(`${this.baseUrl}/ajaxauth/login`, {
        method: 'POST',
        body: formData,
        headers: {
          'User-Agent': 'UFO-Tracker-API/1.0 (Research; +https://ufo-tracker.com)',
        },
      })

      if (!response.ok) {
        throw new Error(`Authentication failed: ${response.statusText}`)
      }

      const cookies = response.headers.get('set-cookie')
      if (cookies) {
        this.authCookie = cookies.split(';')[0]
      }

      logger.info('Successfully authenticated with Space-Track.org')
    } catch (error) {
      logger.error('Space-Track authentication failed:', error)
      throw error
    }
  }

  private async makeAuthenticatedRequest(endpoint: string): Promise<any[]> {
    if (!this.authCookie) {
      await this.authenticate()
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        headers: {
          'Cookie': this.authCookie!,
          'User-Agent': 'UFO-Tracker-API/1.0 (Research; +https://ufo-tracker.com)',
        },
      })

      if (response.status === 401) {
        logger.info('Session expired, re-authenticating...')
        await this.authenticate()
        return this.makeAuthenticatedRequest(endpoint)
      }

      if (!response.ok) {
        throw new Error(`Request failed: ${response.statusText}`)
      }

      const text = await response.text()
      return text.split('\n')
        .filter(line => line.trim())
        .map(line => line.split(','))
    } catch (error) {
      logger.error('Space-Track API request failed:', error)
      throw error
    }
  }

  async fetchLatest(): Promise<APIResponse> {
    try {
      logger.info('Fetching latest satellite data from Space-Track.org')

      const decayData = await this.makeAuthenticatedRequest(
        '/basicspacedata/query/class/decay/orderby/DECAY_DATE%20desc/limit/10'
      )

      const sightings: APIData[] = []

      for (const record of decayData) {
        if (record.length < 6) continue

        const data = this.validateData({
          date: record[5], // DECAY_DATE
          description: `Satellite decay: ${record[0]} (${record[2]})`,
          category: 'satellite',
          location: {
            text: `Decay reported by ${record[3]}`,
            lat: 0,
            lng: 0,
          },
          url: `${this.baseUrl}/basicspacedata/query/class/decay`,
          metadata: {
            objectId: record[0],
            rcsSize: record[1],
            country: record[3],
            launchSite: record[4],
            source: 'satellite_decay',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      logger.info(`Fetched ${sightings.length} satellite decay records from Space-Track.org`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch latest data from Space-Track.org:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async fetchHistorical(startDate: Date, endDate: Date): Promise<APIResponse> {
    try {
      logger.info(`Fetching historical satellite data from ${startDate.toISOString()} to ${endDate.toISOString()}`)

      const startStr = startDate.toISOString().split('T')[0].replace(/-/g, '')
      const endStr = endDate.toISOString().split('T')[0].replace(/-/g, '')

      const decayData = await this.makeAuthenticatedRequest(
        `/basicspacedata/query/class/decay/DECAY_DATE%20%3E%3D${startStr}%20and%20DECAY_DATE%20%3C%3D${endStr}/orderby/DECAY_DATE%20desc/limit/100`
      )

      const sightings: APIData[] = []

      for (const record of decayData) {
        if (record.length < 6) continue

        const data = this.validateData({
          date: record[5],
          description: `Satellite decay: ${record[0]} (${record[2]})`,
          category: 'satellite',
          location: {
            text: `Decay reported by ${record[3]} from launch site ${record[4]}`,
            lat: 0,
            lng: 0,
          },
          url: `${this.baseUrl}/basicspacedata/query/class/decay`,
          metadata: {
            objectId: record[0],
            rcsSize: record[1],
            country: record[3],
            launchSite: record[4],
            source: 'satellite_decay',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      logger.info(`Fetched ${sightings.length} historical satellite decay records`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch historical data from Space-Track.org:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async getActiveSatellites(): Promise<SatelliteData[]> {
    try {
      const data = await this.makeAuthenticatedRequest(
        '/basicspacedata/query/class/satcat/CURRENT_CODE%20%3C%3E%20Y/orderby/OBJECT_NAME/format/json'
      )

      return data.map(record => ({
        OBJECT_ID: record[0],
        OBJECT_NAME: record[1],
        EPOCH: record[2],
        MEAN_MOTION: parseFloat(record[3]),
        ECCENTRICITY: parseFloat(record[4]),
        INCLINATION: parseFloat(record[5]),
        RA_OF_ASC_NODE: parseFloat(record[6]),
        ARG_OF_PERICENTER: parseFloat(record[7]),
        MEAN_ANOMALY: parseFloat(record[8]),
        BSTAR: parseFloat(record[9]),
        MEAN_MOTION_DOT: parseFloat(record[10]),
        REV_AT_EPOCH: parseInt(record[11]),
      }))
    } catch (error) {
      logger.error('Failed to fetch active satellites:', error)
      throw error
    }
  }
}