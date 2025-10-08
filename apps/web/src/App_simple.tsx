import { useState } from 'react'

function App() {
  const [count, setCount] = useState(0)

  console.log('Simple App rendering')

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
              📍 Demo Mode
            </div>
            <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" title="System Online" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="text-8xl mb-6 opacity-20">🛸</div>
          <h2 className="text-4xl font-bold text-white mb-4">
            UFO Sightings Tracker
          </h2>
          <p className="text-xl text-gray-300 mb-8">
            React + Vite + Tailwind CSS Setup Working!
          </p>

          <div className="glass-card p-6 max-w-md">
            <h3 className="text-xl font-semibold mb-4">Test Interactive Elements</h3>
            <button
              onClick={() => setCount(count + 1)}
              className="btn-primary mb-4"
            >
              Click Count: {count}
            </button>
            <p className="text-sm text-gray-400">
              If you can see this and click the button, the basic setup is working!
            </p>
          </div>

          <div className="mt-8 space-x-4">
            <button className="bg-red-500 text-white px-4 py-2 rounded">Tier 1</button>
            <button className="bg-orange-500 text-white px-4 py-2 rounded">Tier 2</button>
            <button className="bg-yellow-500 text-black px-4 py-2 rounded">Tier 3</button>
            <button className="bg-blue-500 text-white px-4 py-2 rounded">Tier 4</button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-gray-900 to-transparent p-4">
        <div className="text-center text-xs text-gray-400">
          <p>UFO Sightings Tracker • Demo Mode • {new Date().toLocaleString()}</p>
        </div>
      </footer>
    </div>
  )
}

export default App