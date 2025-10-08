import { useEffect, useRef } from 'react'
import loader from '@/lib/google-maps'
import { SightingWithCoords } from '@/lib/supabase'
import { MarkerClusterer } from '@googlemaps/markerclusterer'

interface GoogleMapViewProps {
  sightings: SightingWithCoords[]
  userLocation: { lat: number; lng: number } | null
}

export function GoogleMapView({ sightings, userLocation }: GoogleMapViewProps) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<google.maps.Map | null>(null)
  const markersRef = useRef<google.maps.Marker[]>([])
  const clustererRef = useRef<MarkerClusterer | null>(null)
  const userMarkerRef = useRef<google.maps.Marker | null>(null)

  // Initialize map
  useEffect(() => {
    if (!mapRef.current || !userLocation) return

    loader.load().then(() => {
      const map = new google.maps.Map(mapRef.current!, {
        center: userLocation,
        zoom: 8,
        mapId: 'UFO_SIGHTINGS_MAP',
        disableDefaultUI: true,
        zoomControl: true,
        fullscreenControl: true,
        styles: [
          {
            featureType: 'poi',
            elementType: 'labels',
            stylers: [{ visibility: 'off' }]
          }
        ]
      })

      // User location marker
      const userMarker = new google.maps.Marker({
        position: userLocation,
        map,
        title: 'Ihr Standort',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#4285F4',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3
        },
        zIndex: 1000
      })

      mapInstanceRef.current = map
      userMarkerRef.current = userMarker
    })
  }, [userLocation])

  // Update sighting markers
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !sightings || sightings.length === 0) return

    // Clear existing markers
    markersRef.current.forEach(m => m.setMap(null))
    if (clustererRef.current) {
      clustererRef.current.clearMarkers()
    }

    // Create new markers
    const newMarkers = sightings.map(sighting => {
      const marker = new google.maps.Marker({
        position: { lat: sighting.lat, lng: sighting.lng },
        title: sighting.shape,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: getTierColor(sighting.tier),
          fillOpacity: 0.9,
          strokeColor: '#ffffff',
          strokeWeight: 2
        }
      })

      // Info window
      const infoWindow = new google.maps.InfoWindow({
        content: createInfoWindowContent(sighting)
      })

      marker.addListener('click', () => {
        infoWindow.open(map, marker)
      })

      return marker
    })

    // Add clustering
    const clusterer = new MarkerClusterer({
      map,
      markers: newMarkers,
      algorithm: new MarkerClusterer.GridAlgorithm({ gridSize: 60 })
    })

    markersRef.current = newMarkers
    clustererRef.current = clusterer

    // Fit bounds
    if (newMarkers.length > 0) {
      const bounds = new google.maps.LatLngBounds()
      newMarkers.forEach(m => {
        const pos = m.getPosition()
        if (pos) bounds.extend(pos)
      })
      
      if (userLocation) {
        bounds.extend(userLocation)
      }

      map.fitBounds(bounds)
    }
  }, [sightings, userLocation])

  return <div ref={mapRef} className="w-full h-full" />
}

function getTierColor(tier: string): string {
  const colors: Record<string, string> = {
    tier1: '#EF4444',
    tier2: '#F97316',
    tier3: '#EAB308',
    tier4: '#3B82F6',
    spam: '#6B7280'
  }
  return colors[tier] || colors.tier3
}

function createInfoWindowContent(sighting: SightingWithCoords): string {
  const date = new Date(sighting.datetime).toLocaleDateString('de-DE', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

  return `
    <div style="padding: 12px; max-width: 300px;">
      <h3 style="margin: 0 0 8px 0; font-size: 16px; font-weight: bold;">
        ${sighting.shape.toUpperCase()}
      </h3>
      <div style="margin-bottom: 8px;">
        <div style="font-size: 12px; color: #666;">
          ${date}
        </div>
        <div style="font-size: 12px; color: #666;">
          ${sighting.address || 'Standort nicht angegeben'}
        </div>
      </div>
      <p style="margin: 0; font-size: 13px; line-height: 1.4;">
        ${sighting.description.substring(0, 150)}${sighting.description.length > 150 ? '...' : ''}
      </p>
      <div style="margin-top: 8px;">
        <span style="
          display: inline-block;
          padding: 2px 8px;
          background: ${getTierColor(sighting.tier)};
          color: white;
          border-radius: 12px;
          font-size: 11px;
          font-weight: bold;
        ">
          ${sighting.tier.toUpperCase()}
        </span>
      </div>
    </div>
  `
}
