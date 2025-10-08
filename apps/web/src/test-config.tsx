// Test configuration - can be removed after verification
console.log('=== Environment Configuration Test ===')
console.log('Google Maps API Key:', import.meta.env.VITE_MAPBOX_TOKEN ? '✅ Found' : '❌ Missing')
console.log('Supabase URL:', import.meta.env.VITE_SUPABASE_URL)
console.log('Supabase Key:', import.meta.env.VITE_SUPABASE_ANON_KEY ? '✅ Found' : '❌ Missing')
console.log('==========================================')

// Test Google Maps API key format
const apiKey = import.meta.env.VITE_MAPBOX_TOKEN
if (apiKey) {
  if (apiKey.startsWith('AIza')) {
    console.log('✅ Google Maps API key format looks correct')
  } else {
    console.log('⚠️ Google Maps API key format might be incorrect')
  }
}