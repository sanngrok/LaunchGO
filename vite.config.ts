import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { localBackendPlugin } from './dev/localBackendPlugin.ts'

// https://vite.dev/config/
export default defineConfig({
  // localBackendPlugin 은 개발 서버에서만 동작합니다 (Supabase 키가 없을 때의 로컬 대역).
  plugins: [react(), localBackendPlugin()],
})
