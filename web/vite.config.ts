import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { API_URL = 'http://localhost:8000' } = loadEnv(mode, '.', '')
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { '/api': API_URL } },
  }
})
