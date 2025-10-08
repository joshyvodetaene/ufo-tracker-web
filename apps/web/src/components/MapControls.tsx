import { useState } from 'react'
import type { SightingsFilter } from '@/types'

interface MapControlsProps {
  onFilterChange: (filter: SightingsFilter) => void
  showSightings: boolean
  onToggleSightings: () => void
  loading?: boolean
  sightingCount?: number
}

export default function MapControls({
  onFilterChange,
  showSightings,
  onToggleSightings,
  loading = false,
  sightingCount = 0
}: MapControlsProps) {
  const [filter, setFilter] = useState<SightingsFilter>({
    timeRange: 'all',
    categories: []
  })
  const [startingCollection, setStartingCollection] = useState(false)

  const handleTimeRangeChange = (timeRange: SightingsFilter['timeRange']) => {
    const newFilter = { ...filter, timeRange }
    setFilter(newFilter)
    onFilterChange(newFilter)
  }

  const handleTierToggle = (tier: string) => {
    const tiers = filter.tier || []
    const newTiers = tiers.includes(tier as any)
      ? tiers.filter(t => t !== tier)
      : [...tiers, tier as any]

    const newFilter = { ...filter, tier: newTiers }
    setFilter(newFilter)
    onFilterChange(newFilter)
  }

  const handleStartSightings = async () => {
    if (!showSightings) {
      // Trigger data collection when showing sightings for the first time
      setStartingCollection(true)
      try {
        const response = await fetch('http://localhost:3001/api/v1/crawler/start-sightings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          }
        })

        if (response.ok) {
          const result = await response.json()
          console.log('Data collection started:', result)
        } else {
          console.warn('Failed to start data collection')
        }
      } catch (error) {
        console.error('Error starting data collection:', error)
      } finally {
        setStartingCollection(false)
      }
    }

    onToggleSightings()
  }

  return (
    <div className="absolute top-0 left-0 right-0 z-10 p-6">
      {/* Main Button */}
      <div className="flex justify-center mb-4">
        <button
          onClick={handleStartSightings}
          disabled={loading || startingCollection}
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
          {loading || startingCollection ? (
            <span className="flex items-center gap-3">
              <div className="loading-spinner"></div>
              {startingCollection ? 'Starting Data Collection...' : 'Loading Sightings...'}
            </span>
          ) : showSightings ? (
            '❌ Hide Sightings'
          ) : (
            '🚀 Start Sightings'
          )}
        </button>
      </div>

      {/* Filter Controls */}
      {showSightings && (
        <div className="flex justify-center gap-4 flex-wrap">
          {/* Time Range Filter */}
          <div className="glass-card p-3">
            <label className="text-xs text-gray-300 mb-2 block">Time Range</label>
            <div className="flex gap-2">
              {[
                { value: '24h', label: '24h' },
                { value: '7d', label: '7d' },
                { value: '30d', label: '30d' },
                { value: 'all', label: 'All' }
              ].map(option => (
                <button
                  key={option.value}
                  onClick={() => handleTimeRangeChange(option.value as any)}
                  className={`
                    px-3 py-1 text-xs font-semibold rounded-full transition-all
                    ${filter.timeRange === option.value
                      ? 'bg-blue-500 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }
                  `}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tier Filter */}
          <div className="glass-card p-3">
            <label className="text-xs text-gray-300 mb-2 block">Classification</label>
            <div className="flex gap-2">
              {[
                { value: 'tier1', label: 'T1', color: 'bg-red-500' },
                { value: 'tier2', label: 'T2', color: 'bg-orange-500' },
                { value: 'tier3', label: 'T3', color: 'bg-yellow-500' },
                { value: 'tier4', label: 'T4', color: 'bg-blue-500' }
              ].map(tier => (
                <button
                  key={tier.value}
                  onClick={() => handleTierToggle(tier.value)}
                  className={`
                    w-8 h-8 rounded-full border-2 border-white/50 transition-all
                    ${tier.color}
                    ${filter.tier?.includes(tier.value as any)
                      ? 'ring-2 ring-white scale-110'
                      : 'opacity-70 hover:opacity-100'
                    }
                  `}
                  title={`${tier.label} - ${getTierLabel(tier.value)}`}
                >
                  <span className="sr-only">{tier.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sighting Count */}
      {showSightings && sightingCount > 0 && (
        <div className="absolute bottom-6 left-6 glass-card p-4 min-w-[200px]">
          <div className="text-sm text-gray-300 mb-1">Displayed Sightings</div>
          <div className="text-2xl font-bold text-blue-400">{sightingCount}</div>
          <div className="text-xs text-gray-400 mt-1">
            Last updated: {new Date().toLocaleTimeString()}
          </div>
        </div>
      )}

      {/* Legend */}
      {showSightings && (
        <div className="absolute bottom-6 right-6 glass-card p-4">
          <div className="text-sm font-semibold mb-3">Classification Legend</div>
          <div className="space-y-2">
            {[
              { tier: 'tier1', label: 'Tier 1 - Very Credible', color: 'bg-red-500' },
              { tier: 'tier2', label: 'Tier 2 - Credible', color: 'bg-orange-500' },
              { tier: 'tier3', label: 'Tier 3 - Unexplained', color: 'bg-yellow-500' },
              { tier: 'tier4', label: 'Tier 4 - Likely Explainable', color: 'bg-blue-500' }
            ].map(item => (
              <div key={item.tier} className="flex items-center gap-2">
                <div className={`w-4 h-4 rounded-full border-2 border-white/50 ${item.color}`} />
                <span className="text-xs text-gray-300">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function getTierLabel(tier: string) {
  const labels = {
    tier1: 'Very Credible',
    tier2: 'Credible',
    tier3: 'Unexplained',
    tier4: 'Likely Explainable'
  }
  return labels[tier as keyof typeof labels] || 'Unknown'
}