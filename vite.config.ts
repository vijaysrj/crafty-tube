import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import legacy from '@vitejs/plugin-legacy'

// The legacy build lets older smart-TV browsers (LG webOS, Samsung Tizen) run the app.
export default defineConfig({
  plugins: [react(), legacy({ targets: ['chrome >= 53', 'safari >= 11'], modernPolyfills: true })],
})
