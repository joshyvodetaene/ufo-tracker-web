import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { GoogleMapView } from '@/components/Map/GoogleMapView'
import { supabase, type SightingWithCoords } from '@/lib/supabase'

export default function SimpleView() {
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [showSightings, setShowSightings] = useState(false)

  // Get user location
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          })
        },
        (error) => {
          console.error('Geolocation error:', error)
          // Fallback to center of Germany
          setUserLocation({ lat: 51.1657, lng: 10.4515 })
        }
      )
    } else {
      setUserLocation({ lat: 51.1657, lng: 10.4515 })
    }
  }, [])

  // Fetch sightings
  const { data: sightings, isLoading } = useQuery({
    queryKey: ['sightings', showSightings],
    queryFn: async () => {
      if (!showSightings) return []

      const { data, error } = await supabase
        .from('sightings')
        .select('*')
        .eq('review_status', 'reviewed')
        .neq('tier', 'spam')
        .order('datetime', { ascending: false })
        .limit(1000)

      if (error) throw error

      // Parse geography to lat/lng
      return (data || []).map(s => {
        // PostGIS returns location as: SRID=4326;POINT(lng lat)
        const matches = s.location?.match(/POINT\(([^ ]+) ([^ ]+)\)/)
        return {
          ...s,
          lat: matches ? parseFloat(matches[2]) : 0,
          lng: matches ? parseFloat(matches[1]) : 0
        }
      }) as SightingWithCoords[]
    },
    enabled: showSightings
  })

  // Realtime subscription
  useEffect(() => {
    if (!showSightings) return

    const channel = supabase
      .channel('sightings-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sightings',
          filter: 'tier=neq.spam'
        },
        () => {
          console.log('New sighting detected')
          // React Query will refetch automatically
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [showSightings])

  return (
    <div className="relative w-screen h-screen overflow-hidden">
      {/* Google Map - Full Screen */}
      <GoogleMapView 
        sightings={showSightings ? (sightings || []) : []} 
        userLocation={userLocation}
      />

      {/* Main Button */}
      <div className="absolute top-0 left-0 right-0 flex justify-center pt-6 z-10">
        <button
          onClick={() => setShowSightings(!showSightings)}
          disabled={isLoading}
          className="
            relative overflow-hidden
            bg-gradient-to-r from-blue-600 to-blue-700
            hover:from-blue-700 hover:to-blue-800
            text-white font-bold text-xl
            py-5 px-12 rounded-full
            shadow-2xl
            transition-all duration-300
            hover:scale-105 hover:shadow-3xl
            disabled:opacity-50 disabled:cursor-not-allowed
            focus:outline-none focus:ring-4 focus:ring-blue-300
          "
        >
          {isLoading ? (
            <span className="flex items-center gap-3">
              <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24">
                <circle 
                  className="opacity-25" 
                  cx="12" 
                  cy="12" 
                  r="10" 
                  stroke="currentColor" 
                  strokeWidth="4"
                  fill="none"
                />
                <path 
                  className="opacity-75" 
                  fill="currentColor" 
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Lade Sichtungen...
            </span>
          ) : showSightings ? (
            '❌ Verstecken'
          ) : (
            '👁️ Alle Sichtungen anzeigen'
          )}
        </button>
      </div>

      {/* Stats Card */}
      {showSightings && sightings && sightings.length > 0 && (
        <div className="
          absolute bottom-6 left-6 z-10
          bg-white/95 backdrop-blur-sm
          rounded-xl shadow-xl
          p-4 min-w-[200px]
          border border-gray-200
        ">
          <div className="text-sm text-gray-600 mb-1">Angezeigte Sichtungen</div>
          <div className="text-3xl font-bold text-blue-600">
            {sightings.length}
          </div>
          <div className="mt-2 pt-2 border-t border-gray-200">
            <div className="text-xs text-gray-500">
              Letzte Aktualisierung: {new Date().toLocaleTimeString('de-DE')}
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      {showSightings && (
        <div className="
          absolute bottom-6 right-6 z-10
          bg-white/95 backdrop-blur-sm
          rounded-xl shadow-xl
          p-4
          border border-gray-200
        ">
          <div className="text-sm font-semibold mb-3 text-gray-700">
            Klassifizierung
          </div>
          <div className="space-y-2">
            {[
              { tier: 'tier1', label: 'Tier 1 - Sehr glaubwürdig', color: '#EF4444' },
              { tier: 'tier2', label: 'Tier 2 - Glaubwürdig', color: '#F97316' },
              { tier: 'tier3', label: 'Tier 3 - Ungeklärt', color: '#EAB308' },
              { tier: 'tier4', label: 'Tier 4 - Wahrscheinlich erklärbar', color: '#3B82F6' }
            ].map(item => (
              <div key={item.tier} className="flex items-center gap-2">
                <div 
                  className="w-4 h-4 rounded-full border-2 border-white shadow"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-xs text-gray-600">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Location Indicator */}
      {userLocation && (
        <div className="
          absolute top-24 left-1/2 transform -translate-x-1/2 z-10
          bg-blue-500/90 backdrop-blur-sm
          text-white text-sm font-medium
          py-2 px-4 rounded-full
          shadow-lg
        ">
          📍 Ihr Standort: {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)}
        </div>
      )}

      {/* Empty State */}
      {showSightings && sightings && sightings.length === 0 && !isLoading && (
        <div className="
          absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-10
          bg-white/95 backdrop-blur-sm
          rounded-2xl shadow-2xl
          p-8 text-center
          border border-gray-200
        ">
          <div className="text-6xl mb-4">🛸</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">
            Keine Sichtungen gefunden
          </h2>
          <p className="text-gray-600">
            Derzeit sind keine verifizierten Sichtungen in der Datenbank.
          </p>
        </div>
      )}
    </div>
  )
}
