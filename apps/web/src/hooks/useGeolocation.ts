import { useState, useEffect } from 'react'
import type { UserLocation } from '@/types'

const DEFAULT_LOCATION: UserLocation = { lat: 52.5200, lng: 13.4050 } // Berlin

export function useGeolocation() {
  const [location, setLocation] = useState<UserLocation | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser')
      setLocation(DEFAULT_LOCATION)
      setLoading(false)
      return
    }

    const handleSuccess = (position: GeolocationPosition) => {
      setLocation({
        lat: position.coords.latitude,
        lng: position.coords.longitude
      })
      setLoading(false)
    }

    const handleError = (error: GeolocationPositionError) => {
      console.error('Geolocation error:', error)
      setError(error.message)
      setLocation(DEFAULT_LOCATION)
      setLoading(false)
    }

    // Get current position
    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      handleError,
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 300000 // 5 minutes
      }
    )

    // Watch position updates
    const watchId = navigator.geolocation.watchPosition(
      handleSuccess,
      handleError,
      {
        enableHighAccuracy: false, // Less aggressive for watching
        timeout: 15000,
        maximumAge: 600000 // 10 minutes
      }
    )

    return () => {
      navigator.geolocation.clearWatch(watchId)
    }
  }, [])

  return { location, loading, error }
}