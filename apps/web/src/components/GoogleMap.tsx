import { useEffect, useRef, useState } from 'react'
import { DEFAULT_MAP_CONFIG, MARKER_ICONS, calculateDistance, formatDistance } from '@/lib/google-maps'
import type { Sighting, UserLocation } from '@/types'

interface GoogleMapProps {
  sightings: Sighting[]
  userLocation: UserLocation | null
  className?: string
}

export default function GoogleMap({ sightings, userLocation, className }: GoogleMapProps) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapRefInstance = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const [mapLoaded, setMapLoaded] = useState(false)
  const [selectedSighting, setSelectedSighting] = useState<Sighting | null>(null)

  useEffect(() => {
    // Check if Google Maps API key is available
    const apiKey = import.meta.env.VITE_MAPBOX_TOKEN || window.GOOGLE_MAPS_API_KEY
    console.log('Google Maps API Key:', apiKey ? `${apiKey.substring(0, 10)}...` : 'Not found')

    if (!apiKey || apiKey === 'YOUR_API_KEY') {
      console.warn('Google Maps API key not configured. Using fallback mode.')
      setMapLoaded(true) // Set as loaded to show fallback UI
      return
    }

    const loadGoogleMaps = () => {
      if (window.google && window.google.maps && mapRef.current) {
        initializeMap()
        setMapLoaded(true)
      }
    }

    const initMap = () => {
      loadGoogleMaps()
    }

    // Load Google Maps script
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=initMap`
    script.async = true
    script.defer = true

    // If Google Maps is already loaded
    if (window.google && window.google.maps) {
      loadGoogleMaps()
    } else {
      // Set up callback for when Google Maps loads
      window.initMap = initMap
      document.head.appendChild(script)
    }

    return () => {
      if (window.initMap === initMap) {
        window.initMap = () => {}
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script)
      }
    }
  }, [])

  const initializeMap = () => {
    if (!mapRef.current || !window.google || !window.google.maps) return

    const center = userLocation || DEFAULT_MAP_CONFIG.center

    const map = new window.google.maps.Map(mapRef.current, {
      ...DEFAULT_MAP_CONFIG,
      center,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: true,
    })

    mapRefInstance.current = map
  }

  useEffect(() => {
    if (!mapLoaded || !mapRefInstance.current) return

    // Clear existing markers
    markersRef.current.forEach(marker => marker.setMap(null))
    markersRef.current = []

    // Add markers for sightings
    sightings.forEach(sighting => {
      const marker = new window.google.maps.Marker({
        position: sighting.location,
        map: mapRefInstance.current,
        title: `${sighting.shape} sighting`,
        icon: MARKER_ICONS[sighting.tier],
        animation: window.google.maps.Animation.DROP
      })

      // Create info window
      const infoWindow = new window.google.maps.InfoWindow({
        content: createInfoWindowContent(sighting, userLocation)
      })

      marker.addListener('click', () => {
        infoWindow.open(mapRefInstance.current, marker)
        setSelectedSighting(sighting)
      })

      markersRef.current.push(marker)
    })

    // Add user location marker
    if (userLocation) {
      const userMarker = new window.google.maps.Marker({
        position: userLocation,
        map: mapRefInstance.current,
        title: 'Your Location',
        icon: {
          url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(`
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="12" r="8" fill="#3b82f6" stroke="#fff" stroke-width="3"/>
              <circle cx="12" cy="12" r="3" fill="#fff"/>
            </svg>
          `),
          scaledSize: { width: 40, height: 40 }
        },
        zIndex: 1000
      })

      markersRef.current.push(userMarker)
    }
  }, [sightings, userLocation, mapLoaded])

  const createInfoWindowContent = (sighting: Sighting, userLocation: UserLocation | null) => {
    const distance = userLocation
      ? calculateDistance(
          userLocation.lat,
          userLocation.lng,
          sighting.location.lat,
          sighting.location.lng
        )
      : null

    return `
      <div class="p-4 max-w-xs">
        <h3 class="font-bold text-lg mb-2">${sighting.shape.charAt(0).toUpperCase() + sighting.shape.slice(1)} Sighting</h3>
        <div class="space-y-2 text-sm">
          <p><strong>Date:</strong> ${new Date(sighting.datetime).toLocaleString()}</p>
          <p><strong>Duration:</strong> ${sighting.duration}</p>
          <p><strong>Location:</strong> ${sighting.address || `${sighting.location.lat.toFixed(4)}, ${sighting.location.lng.toFixed(4)}`}</p>
          ${distance ? `<p><strong>Distance from you:</strong> ${formatDistance(distance)}</p>` : ''}
          <p class="text-gray-600">${sighting.description.substring(0, 200)}${sighting.description.length > 200 ? '...' : ''}</p>
          ${sighting.source ? `<p class="text-xs text-gray-500">Source: ${sighting.source}</p>` : ''}
          <div class="mt-3">
            <span class="inline-block px-2 py-1 text-xs font-semibold rounded-full ${getTierBadgeClass(sighting.tier)}">
              ${getTierLabel(sighting.tier)}
            </span>
          </div>
        </div>
      </div>
    `
  }

  const getTierBadgeClass = (tier: string) => {
    const classes = {
      tier1: 'bg-red-500 text-white',
      tier2: 'bg-orange-500 text-white',
      tier3: 'bg-yellow-500 text-black',
      tier4: 'bg-blue-500 text-white'
    }
    return classes[tier as keyof typeof classes] || 'bg-gray-500 text-white'
  }

  const getTierLabel = (tier: string) => {
    const labels = {
      tier1: 'Tier 1 - Very Credible',
      tier2: 'Tier 2 - Credible',
      tier3: 'Tier 3 - Unexplained',
      tier4: 'Tier 4 - Likely Explainable'
    }
    return labels[tier as keyof typeof labels] || 'Unknown'
  }

  return (
    <div className={`relative ${className}`}>
      <div
        ref={mapRef}
        className="w-full h-full bg-gray-800"
      />

      {!mapLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
          <div className="text-center">
            <div className="loading-spinner mx-auto mb-4"></div>
            <p className="text-gray-400">Loading map...</p>
          </div>
        </div>
      )}

      {!window.google?.maps && mapLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
          <div className="text-center max-w-md">
            <div className="text-6xl mb-4">🗺️</div>
            <h3 className="text-xl font-semibold text-white mb-2">Map Unavailable</h3>
            <p className="text-gray-300 mb-4">
              Google Maps API key not configured. Add your API key to the .env file as VITE_MAPBOX_TOKEN.
            </p>
            <div className="text-sm text-gray-400">
              Mock data can still be viewed in the console.
            </div>
          </div>
        </div>
      )}

      {selectedSighting && (
        <div className="absolute top-4 right-4 glass-card p-4 max-w-sm">
          <button
            onClick={() => setSelectedSighting(null)}
            className="absolute top-2 right-2 text-gray-400 hover:text-white"
          >
            ✕
          </button>
          <h3 className="font-bold mb-2">Selected Sighting</h3>
          <p className="text-sm text-gray-300">{selectedSighting.description.substring(0, 150)}...</p>
        </div>
      )}
    </div>
  )
}