import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The frontend only talks to the API; proxy avoids CORS in development.
    proxy: { '/api': 'http://localhost:3000' },
  },
})
