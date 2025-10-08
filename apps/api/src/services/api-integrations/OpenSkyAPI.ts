import { BaseAPIClient, APIResponse, APIData } from './BaseAPIClient'
import { logger } from '../../lib/logger'

interface OpenSkyState {
  icao24: string
  callsign: string
  origin_country: string
  time_position: number
  last_contact: number
  longitude: number
  latitude: number
  baro_altitude: number
  on_ground: boolean
  velocity: number
  true_track: number
  vertical_rate: number
  sensors?: number[]
  geo_altitude?: number
  squawk?: string
  spi?: boolean
  position_source: number
}

interface OpenSkyFlight {
  icao24: string
  firstSeen: number
  estDepartureAirport: string
  lastSeen: number
  estArrivalAirport: string
  callsign: string
  estDepartureAirportHorizDistance: number
  estDepartureAirportVertDistance: number
  estArrivalAirportHorizDistance: number
  estArrivalAirportVertDistance: number
  departureAirportCandidatesCount: number
  arrivalAirportCandidatesCount: number
}

export class OpenSkyAPI extends BaseAPIClient {
  private username?: string
  private password?: string

  constructor(credentials?: { username: string; password: string }) {
    super({
      baseUrl: 'https://opensky-network.org/api',
      requestsPerMinute: 600, // 10 requests per second for authenticated, 1 per 10 seconds for anonymous
      requestsPerHour: 36000,
    })

    if (credentials) {
      this.username = credentials.username
      this.password = credentials.password
    }
  }

  protected getSourceName(): string {
    return 'OpenSky Network'
  }

  protected async makeAuthenticatedRequest(endpoint: string): Promise<any> {
    const url = `${this.baseUrl}${endpoint}`
    const headers: HeadersInit = {
      'User-Agent': 'UFO-Tracker-API/1.0 (Research; +https://ufo-tracker.com)',
    }

    if (this.username && this.password) {
      headers['Authorization'] = `Basic ${Buffer.from(`${this.username}:${this.password}`).toString('base64')}`
    }

    try {
      const response = await fetch(url, { headers })

      if (response.status === 429) {
        logger.warn('Rate limit reached for OpenSky API, waiting...')
        await new Promise(resolve => setTimeout(resolve, 10000)) // Wait 10 seconds
        return this.makeAuthenticatedRequest(endpoint)
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      return await response.json()
    } catch (error) {
      logger.error('OpenSky API request failed:', error)
      throw error
    }
  }

  async fetchLatest(): Promise<APIResponse> {
    try {
      logger.info('Fetching latest flight data from OpenSky Network')

      const response = await this.makeAuthenticatedRequest('/states/all')
      const states = response.states || []

      const sightings: APIData[] = []

      // Process current aircraft states
      for (const state of states) {
        if (!state[6] || !state[5]) continue // Skip if no lat/lng

        const icao24 = state[0]
        const callsign = state[1]?.trim()
        const originCountry = state[2]
        const timePosition = state[3]
        const longitude = state[5]
        const latitude = state[6]
        const baroAltitude = state[7]
        const onGround = state[8]
        const velocity = state[9]
        const trueTrack = state[10]
        const verticalRate = state[11]
        const positionSource = state[17]

        // Filter for potentially interesting aircraft (high altitude, unusual patterns, etc.)
        if (this.isInterestingAircraft(baroAltitude, velocity, trueTrack, verticalRate)) {
          const data = this.validateData({
            date: new Date(timePosition * 1000).toISOString(),
            description: `Aircraft: ${callsign || 'Unknown'} from ${originCountry} at altitude ${Math.round(baroAltitude / 0.3048)}ft`,
            category: 'anomaly', // Aircraft are categorized as anomalies for UFO tracking purposes
            location: {
              lat: latitude,
              lng: longitude,
              text: `Flight: ${callsign || 'Unknown'} (${icao24})`,
            },
            url: `https://opensky-network.org/network/mult playback?icao24=${icao24}`,
            metadata: {
              icao24,
              callsign,
              originCountry,
              altitude: baroAltitude,
              onGround,
              velocity,
              trueTrack,
              verticalRate,
              positionSource,
              source: 'aircraft',
            },
          })

          if (data) {
            sightings.push(data)
          }
        }
      }

      logger.info(`Fetched ${sightings.length} interesting aircraft states from OpenSky Network`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch latest data from OpenSky Network:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async fetchHistorical(startDate: Date, endDate: Date): Promise<APIResponse> {
    try {
      logger.info(`Fetching historical flight data from ${startDate.toISOString()} to ${endDate.toISOString()}`)

      // OpenSky requires authentication for historical data
      if (!this.username || !this.password) {
        logger.warn('Authentication required for historical OpenSky data')
        return {
          success: false,
          data: [],
          error: 'Authentication required for historical data',
        }
      }

      const sightings: APIData[] = []

      // Sample historical data at hourly intervals
      const interval = 3600000 // 1 hour in milliseconds
      for (let time = startDate.getTime(); time <= endDate.getTime(); time += interval) {
        const timestamp = Math.floor(time / 1000)

        try {
          const response = await this.makeAuthenticatedRequest(`/states/all?time=${timestamp}`)
          const states = response.states || []

          for (const state of states) {
            if (!state[6] || !state[5]) continue

            if (this.isInterestingAircraft(state[7], state[9], state[10], state[11])) {
              const data = this.validateData({
                date: new Date(state[3] * 1000).toISOString(),
                description: `Historical aircraft: ${state[1]?.trim() || 'Unknown'}`,
                category: 'anomaly',
                location: {
                  lat: state[6],
                  lng: state[5],
                  text: `Historical flight: ${state[1]?.trim() || 'Unknown'}`,
                },
                url: `https://opensky-network.org/network/mult playback?icao24=${state[0]}`,
                metadata: {
                  icao24: state[0],
                  callsign: state[1]?.trim(),
                  originCountry: state[2],
                  altitude: state[7],
                  velocity: state[9],
                  historical: true,
                  source: 'historical_aircraft',
                },
              })

              if (data) {
                sightings.push(data)
              }
            }
          }
        } catch (error) {
          logger.warn(`Failed to fetch data for timestamp ${timestamp}:`, error)
          // Continue with next timestamp
        }

        // Add small delay to respect rate limits
        await new Promise(resolve => setTimeout(resolve, 100))
      }

      logger.info(`Fetched ${sightings.length} historical aircraft states from OpenSky Network`)

      return {
        success: true,
        data: sightings,
      }
    } catch (error) {
      logger.error('Failed to fetch historical data from OpenSky Network:', error)
      return {
        success: false,
        data: [],
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  private isInterestingAircraft(
    altitude: number,
    velocity: number,
    track: number,
    verticalRate: number
  ): boolean {
    // Convert altitude from meters to feet for comparison
    const altitudeFt = altitude / 0.3048

    // High altitude flights (above 40,000 ft)
    if (altitudeFt > 40000) return true

    // Very high velocity (above 600 knots)
    if (velocity && velocity > 600) return true

    // Extreme vertical rates (above 5000 fpm)
    if (verticalRate && Math.abs(verticalRate) > 5000) return true

    // Hovering or very slow movement at altitude
    if (altitudeFt > 10000 && velocity && velocity < 50) return true

    // Unusual flight patterns (rapid direction changes would require historical data)
    // This is a placeholder for more complex pattern detection

    return false
  }

  async getFlightsInArea(
    lamin: number,
    lomin: number,
    lamax: number,
    lomax: number
  ): Promise<APIData[]> {
    try {
      logger.info(`Fetching flights in specified area: ${lamin},${lomin} to ${lamax},${lomax}`)

      const response = await this.makeAuthenticatedRequest(
        `/states/all?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`
      )

      const states = response.states || []
      const sightings: APIData[] = []

      for (const state of states) {
        if (!state[6] || !state[5]) continue

        const data = this.validateData({
          date: new Date(state[3] * 1000).toISOString(),
          description: `Aircraft in specified area: ${state[1]?.trim() || 'Unknown'}`,
          category: 'anomaly',
          location: {
            lat: state[6],
            lng: state[5],
            text: `Flight: ${state[1]?.trim() || 'Unknown'}`,
          },
          url: `https://opensky-network.org/network/mult playback?icao24=${state[0]}`,
          metadata: {
            icao24: state[0],
            callsign: state[1]?.trim(),
            originCountry: state[2],
            area: `${lamin},${lomin},${lamax},${lomax}`,
            source: 'area_aircraft',
          },
        })

        if (data) {
          sightings.push(data)
        }
      }

      return sightings
    } catch (error) {
      logger.error('Failed to fetch flights in area:', error)
      return []
    }
  }
}