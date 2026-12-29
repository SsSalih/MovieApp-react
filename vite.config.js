import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // API'ye aynı adres üzerinden gidilir: CORS ve yerel HTTPS sertifikası gerekmez.
    proxy: { '/api': 'http://localhost:5176' },
  },
})
