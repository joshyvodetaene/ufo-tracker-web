import { useState } from 'react'
import { useGeolocation } from './hooks/useGeolocation'
import { useSightings } from './hooks/useSightings'
import GoogleMap from './components/GoogleMap'
import MapControls from './components/MapControls'
import type { SightingsFilter } from './types'

function App() {
  const [showSightings, setShowSightings] = useState(false)
  const [filter, setFilter] = useState<SightingsFilter>({})

  const { location: userLocation, loading: locationLoading } = useGeolocation()

  // Only fetch sightings when they should be shown
  const { data: sightings = [], isLoading: sightingsLoading } = useSightings(
    filter,
    showSightings
  )

  const loading = locationLoading || (showSightings && sightingsLoading)

  // Debug logging
  console.log('App render:', { userLocation, loading, showSightings, sightingsCount: sightings.length })

  if (process.env.NODE_ENV === 'development') {
    console.log('App rendering with:', {
      userLocation,
      loading,
      showSightings,
      sightingsCount: sightings.length,
      filter
    })
  }

  return (
    <div className="relative w-full h-screen bg-gray-900 overflow-hidden">
      {/* Header */}
      <header className="absolute top-0 left-0 right-0 z-20 bg-gradient-to-b from-gray-900 to-transparent p-6">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-lg">U</span>
            </div>
            <h1 className="text-2xl font-bold text-white">
              UFO Sightings Tracker
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-sm text-gray-300">
              {userLocation ? (
                <span>📍 {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)}</span>
              ) : (
                <span>📍 Detecting location...</span>
              )}
            </div>
            <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" title="System Online" />
          </div>
        </div>
      </header>

      {/* Google Map */}
      <GoogleMap
        sightings={showSightings ? sightings : []}
        userLocation={userLocation}
        className="w-full h-full"
      />

      {/* Map Controls */}
      <MapControls
        showSightings={showSightings}
        onToggleSightings={() => setShowSightings(!showSightings)}
        loading={loading}
        sightingCount={sightings.length}
        onFilterChange={setFilter}
      />

      {/* Empty State */}
      {showSightings && sightings.length === 0 && !loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="glass-card p-8 text-center max-w-md">
            <div className="text-6xl mb-4">🛸</div>
            <h2 className="text-2xl font-bold text-white mb-2">
              No Sightings Found
            </h2>
            <p className="text-gray-300">
              {filter.timeRange && filter.timeRange !== 'all'
                ? `No sightings found in the selected time range (${filter.timeRange}).`
                : 'No sightings found matching the current filters.'
              }
            </p>
            <p className="text-sm text-gray-400 mt-4">
              Try adjusting your filters or time range to see more results.
            </p>
          </div>
        </div>
      )}

      {/* Initial Welcome State */}
      {!showSightings && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <div className="text-8xl mb-6 opacity-20">🌍</div>
            <h2 className="text-4xl font-bold text-white mb-4">
              Welcome to UFO Tracker
            </h2>
            <p className="text-xl text-gray-300 mb-8">
              Click the button above to explore recent UFO sightings worldwide
            </p>
            <div className="flex justify-center gap-8 text-sm text-gray-400">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-red-500 rounded-full" />
                <span>Very Credible</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-orange-500 rounded-full" />
                <span>Credible</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-yellow-500 rounded-full" />
                <span>Unexplained</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-blue-500 rounded-full" />
                <span>Likely Explainable</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-gray-900 to-transparent p-4">
        <div className="text-center text-xs text-gray-400">
          <p>Real-time UFO sightings tracker • Data collected from public sources • Last updated: {new Date().toLocaleString()}</p>
        </div>
      </footer>
    </div>
  )
}

export default App