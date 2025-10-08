import { Loader } from '@googlemaps/js-api-loader'

const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

if (!apiKey) {
  throw new Error('Missing Google Maps API key')
}

export const loader = new Loader({
  apiKey,
  version: 'weekly',
  libraries: ['places', 'geometry', 'marker']
})

export default loader
