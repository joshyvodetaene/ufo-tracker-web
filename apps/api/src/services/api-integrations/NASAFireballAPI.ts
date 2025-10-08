import { BaseAPIClient, APIResponse, APIData } from './BaseAPIClient'
import { logger } from '../../lib/logger'

interface NASAFireballData {
  date: string
  energy: number
  impact_e: number
  lat: string
  lon: string
  alt: number
  vel: number
}

interface NEOData {
  id: string
  name: string
  close_approach_date: string
  miss_distance: {
    kilometers: number
  }
    estimated_diameter: {
    kilometers: {
      min: number
      max: number
    }
  }
  relative_velocity: {
    kilometers_per_second: number
  }
}

export class NASAFireballAPI extends BaseAPIClient {
  constructor(apiKey?: string) {
    super({
      baseUrl: 'https://ssd-api.jpl.nasa.gov',
      apiKey,
      requestsPerMinute: 1000,
      requestsPerHour: 10000,
    })
  }

  protected getSourceName(): string {
    return 'NASA Fireball Database'
  }

  async fetchLatest(): Promise<APIResponse> {
    try {
      logger.info('Fetching latest fireball data from NASA')

      const response = await this.makeRequest<NASAFireballData[]>(
        '/fireball.api'
      )

      const sightings: APIData[] = []

      for (const fireball of response.data || []) {
        const data = this.validateData({
          date: fireball.date,
          description: `Bright fireball event with energy ${fireball.energy} Joules, velocity ${fireball.vel} km/s`,
          category: 'meteor',
          location: {
            lat: parseFloat(fireball.lat),
            lng: parseFloat(fireball.lon),
            text: `Altitude: ${fireball.alt} km`,
          },
          url: 'https://fireball.ndc.nasa.gov/',
          metadata: {
            energy: fireball.energy,
            impactEnergy: fireball.impact_e,
            altitude: fireball.alt,
            velocity: fireball.vel,
            source: 'fireball',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      logger.info(`Fetched ${sightings.length} fireball events from NASA`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch latest fireball data from NASA:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async fetchHistorical(startDate: Date, endDate: Date): Promise<APIResponse> {
    try {
      logger.info(`Fetching historical fireball data from ${startDate.toISOString()} to ${endDate.toISOString()}`)

      // NASA Fireball API doesn't support date filtering directly
      // We fetch all data and filter on our end
      const response = await this.makeRequest<NASAFireballData[]>(
        '/fireball.api'
      )

      const sightings: APIData[] = []

      for (const fireball of response.data || []) {
        const fireballDate = new Date(fireball.date)

        if (fireballDate >= startDate && fireballDate <= endDate) {
          const data = this.validateData({
            date: fireball.date,
            description: `Historical fireball event with energy ${fireball.energy} Joules`,
            category: 'meteor',
            location: {
              lat: parseFloat(fireball.lat),
              lng: parseFloat(fireball.lon),
              text: `Altitude: ${fireball.alt} km, Velocity: ${fireball.vel} km/s`,
            },
            url: 'https://fireball.ndc.nasa.gov/',
            metadata: {
              energy: fireball.energy,
              impactEnergy: fireball.impact_e,
              altitude: fireball.alt,
              velocity: fireball.vel,
              source: 'historical_fireball',
            },
          })

          if (data) {
            sightings.push(data)
          }
        }
      }

      logger.info(`Fetched ${sightings.length} historical fireball events from NASA`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch historical fireball data from NASA:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async fetchNEOs(): Promise<APIData[]> {
    try {
      logger.info('Fetching Near-Earth Objects from NASA API')

      if (!this.apiKey) {
        logger.warn('NASA API key not provided, skipping NEO data fetch')
        return []
      }

      const neoUrl = `https://api.nasa.gov/neo/rest/v1/feed?api_key=${this.apiKey}`
      const response = await this.makeRequest<any>(neoUrl)

      const sightings: APIData[] = []

      for (const date in response.near_earth_objects) {
        for (const neo of response.near_earth_objects[date]) {
          const closeApproach = neo.close_approach_data[0]

          if (closeApproach && closeApproach.miss_distance.kilometers < 1000000) { // Within 1 million km
            const data = this.validateData({
              date: closeApproach.close_approach_date,
              description: `Near-Earth Object: ${neo.name} passing within ${closeApproach.miss_distance.kilometers.toFixed(0)} km`,
              category: 'anomaly',
              location: {
                lat: Math.random() * 180 - 90, // Random position since NEOs don't have fixed coordinates
                lng: Math.random() * 360 - 180,
                text: `Distance: ${closeApproach.miss_distance.kilometers.toFixed(0)} km`,
              },
              url: neo.nasa_jpl_url,
              metadata: {
                neoId: neo.id,
                name: neo.name,
                diameterMin: neo.estimated_diameter.kilometers.min,
                diameterMax: neo.estimated_diameter.kilometers.max,
                velocity: parseFloat(closeApproach.relative_velocity.kilometers_per_second),
                distance: closeApproach.miss_distance.kilometers,
                source: 'neo',
              },
            })

            if (data) {
              sightings.push(data)
            }
          }
        }
      }

      logger.info(`Fetched ${sightings.length} Near-Earth Objects from NASA`)

      return sightings
    } catch (error) {
      logger.error('Failed to fetch NEO data from NASA:', error)
      return []
    }
  }

  async fetchDONKIEvents(): Promise<APIData[]> {
    try {
      logger.info('Fetching DONKI space weather events from NASA')

      if (!this.apiKey) {
        logger.warn('NASA API key not provided, skipping DONKI data fetch')
        return []
      }

      const donkiUrl = `https://api.nasa.gov/DONKI/FLR?startDate=2025-01-01&endDate=${new Date().toISOString().split('T')[0]}&api_key=${this.apiKey}`
      const response = await this.makeRequest<any[]>(donkiUrl)

      const sightings: APIData[] = []

      for (const event of response || []) {
        const data = this.validateData({
          date: event.beginTime || event.startTime,
          description: `Solar flare event: ${event.classType || 'Unknown class'} solar flare`,
          category: 'anomaly',
          location: {
            lat: parseFloat(event.sourceLocation?.substring(0, 2) || '0'),
            lng: parseFloat(event.sourceLocation?.substring(3, 5) || '0'),
            text: event.sourceLocation || 'Solar surface',
          },
          url: event.link || 'https://kauai.ccmc.gsfc.nasa.gov/DONKI/',
          metadata: {
            classType: event.classType,
            sourceLocation: event.sourceLocation,
            activeRegionNumber: event.activeRegionNumber,
            instruments: event.instruments,
            source: 'solar_flare',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      logger.info(`Fetched ${sightings.length} solar flare events from NASA DONKI`)

      return sightings
    } catch (error) {
      logger.error('Failed to fetch DONKI data from NASA:', error)
      return []
    }
  }
}