import { useQuery } from '@tanstack/react-query'
import { getSightings } from '@/lib/supabase'
import type { Sighting, SightingsFilter } from '@/types'

export function useSightings(filter?: SightingsFilter, enabled = true) {
  return useQuery({
    queryKey: ['sightings', filter],
    queryFn: () => getSightings(filter),
    staleTime: 1000 * 60 * 5, // 5 minutes
    gcTime: 1000 * 60 * 10, // 10 minutes
    enabled
  })
}

export function useSighting(id: string) {
  return useQuery({
    queryKey: ['sighting', id],
    queryFn: () => getSightingById(id),
    enabled: !!id
  })
}

async function getSightingById(id: string) {
  const { getSightingById } = await import('@/lib/supabase')
  return getSightingById(id)
}