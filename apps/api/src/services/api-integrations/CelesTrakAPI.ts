import { BaseAPIClient, APIResponse, APIData } from './BaseAPIClient'
import { logger } from '../../lib/logger'

interface TLEData {
  name: string
  line1: string
  line2: string
}

interface SatellitePosition {
  name: string
  latitude: number
  longitude: number
  altitude: number
  timestamp: string
}

export class CelesTrakAPI extends BaseAPIClient {
  constructor() {
    super({
      baseUrl: 'https://celestrak.org',
      requestsPerMinute: 100,
      requestsPerHour: 10000,
    })
  }

  protected getSourceName(): string {
    return 'CelesTrak'
  }

  private parseTLE(tleData: string[]): TLEData[] {
    const satellites: TLEData[] = []

    for (let i = 0; i < tleData.length; i += 3) {
      if (i + 2 < tleData.length) {
        satellites.push({
          name: tleData[i].trim(),
          line1: tleData[i + 1].trim(),
          line2: tleData[i + 2].trim(),
        })
      }
    }

    return satellites
  }

  private async fetchTLEData(category: string): Promise<TLEData[]> {
    try {
      const response = await this.makeRequest<string>(`/NORAD/elements/gp.php?GROUP=${category}&FORMAT=tle`)
      const lines = response.split('\n').filter(line => line.trim())
      return this.parseTLE(lines)
    } catch (error) {
      logger.error(`Failed to fetch TLE data for category ${category}:`, error)
      return []
    }
  }

  private calculateSatellitePosition(tle: TLEData, timestamp: Date): SatellitePosition | null {
    try {
      // Simplified position calculation - in production, use a proper SGP4 library
      // This is a placeholder that would need proper implementation

      const meanMotion = parseFloat(tle.line2.substring(52, 63))
      const inclination = parseFloat(tle.line2.substring(8, 16))
      const raan = parseFloat(tle.line2.substring(17, 25))

      // Generate a pseudo-position based on orbital elements
      const timeDiff = (timestamp.getTime() - Date.now()) / 1000
      const period = (1440 / meanMotion) * 60 // minutes to seconds

      const anomaly = (2 * Math.PI * timeDiff / period) % (2 * Math.PI)

      const latitude = Math.asin(Math.sin(inclination * Math.PI / 180) * Math.sin(anomaly)) * 180 / Math.PI
      const longitude = (raan + Math.atan2(Math.cos(anomaly) * Math.cos(inclination * Math.PI / 180), Math.sin(anomaly)) * 180 / Math.PI + 180) % 360 - 180

      return {
        name: tle.name,
        latitude,
        longitude,
        altitude: 408 + Math.random() * 100, // ISS altitude with variation
        timestamp: timestamp.toISOString(),
      }
    } catch (error) {
      logger.error('Failed to calculate satellite position:', error)
      return null
    }
  }

  async fetchLatest(): Promise<APIResponse> {
    try {
      logger.info('Fetching latest satellite data from CelesTrak')

      // Get active satellites
      const activeSatellites = await this.fetchTLEData('active')
      const starlinkSatellites = await this.fetchTLEData('starlink')

      const allSatellites = [...activeSatellites, ...starlinkSatellites]
      const sightings: APIData[] = []

      // Generate current positions for a subset of satellites
      const currentTime = new Date()
      const sampleSize = Math.min(50, allSatellites.length) // Limit to prevent overwhelming data

      for (let i = 0; i < sampleSize; i++) {
        const satellite = allSatellites[i]
        const position = this.calculateSatellitePosition(satellite, currentTime)

        if (position) {
          const data = this.validateData({
            date: position.timestamp,
            description: `Active satellite: ${position.name} at altitude ${position.altitude.toFixed(1)}km`,
            category: 'satellite',
            location: {
              lat: position.latitude,
              lng: position.longitude,
              text: position.name,
            },
            url: `https://celestrak.org/NORAD/elements/gp.php?NAME=${encodeURIComponent(position.name)}`,
            metadata: {
              satelliteName: position.name,
              altitude: position.altitude,
              inclination: satellite.line2.substring(8, 16),
              meanMotion: satellite.line2.substring(52, 63),
              source: 'active_satellite',
            },
          })

          if (data) {
            sightings.push(data)
          }
        }
      }

      logger.info(`Fetched ${sightings.length} satellite positions from CelesTrak`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch latest data from CelesTrak:', error)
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

      // CelesTrak doesn't provide historical TLE data via simple API
      // For historical data, we'd need to implement TLE propagation
      // This is a simplified implementation

      const activeSatellites = await this.fetchTLEData('active')
      const sightings: APIData[] = []

      const timeRange = endDate.getTime() - startDate.getTime()
      const interval = Math.max(timeRange / 100, 3600000) // At most 100 points, minimum 1 hour intervals

      const sampleSize = Math.min(20, activeSatellites.length)

      for (let i = 0; i < sampleSize; i++) {
        const satellite = activeSatellites[i]

        for (let time = startDate.getTime(); time <= endDate.getTime(); time += interval) {
          const timestamp = new Date(time)
          const position = this.calculateSatellitePosition(satellite, timestamp)

          if (position) {
            const data = this.validateData({
              date: position.timestamp,
              description: `Historical satellite position: ${position.name}`,
              category: 'satellite',
              location: {
                lat: position.latitude,
                lng: position.longitude,
                text: position.name,
              },
              url: `https://celestrak.org/NORAD/elements/gp.php?NAME=${encodeURIComponent(position.name)}`,
              metadata: {
                satelliteName: position.name,
                altitude: position.altitude,
                historical: true,
                source: 'historical_satellite',
              },
            })

            if (data) {
              sightings.push(data)
            }
          }
        }
      }

      logger.info(`Fetched ${sightings.length} historical satellite positions from CelesTrak`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch historical data from CelesTrak:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async getSOCCRATESData(): Promise<APIData[]> {
    try {
      logger.info('Fetching SOCCRATES conjunction data from CelesTrak')

      const response = await this.makeRequest<string>(
        '/SOCRATES/data/CONJUNCTIONS.json'
      )

      const conjunctions = JSON.parse(response)
      const sightings: APIData[] = []

      for (const conjunction of conjunctions || []) {
        const data = this.validateData({
          date: conjunction.TCA,
          description: `Satellite conjunction: ${conjunction.OBJECT_NAME_1} and ${conjunction.OBJECT_NAME_2}`,
          category: 'anomaly',
          location: {
            lat: parseFloat(conjunction.MISS_DISTANCE || '0'),
            lng: parseFloat(conjunction.RELATIVE_SPEED || '0'),
            text: `Conjunction at TCA: ${conjunction.TCA}`,
          },
          url: 'https://celestrak.org/SOCRATES/',
          metadata: {
            object1: conjunction.OBJECT_NAME_1,
            object2: conjunction.OBJECT_NAME_2,
            missDistance: conjunction.MISS_DISTANCE,
            probability: conjunction.PROBABILITY,
            source: 'satellite_conjunction',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      return sightings
    } catch (error) {
      logger.error('Failed to fetch SOCCRATES data:', error)
      return []
    }
  }
}