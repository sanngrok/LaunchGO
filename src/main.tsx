import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// 순서가 중요합니다: 글꼴 → 리셋 → 컴포넌트 → 테마 → 앱 전용 스타일
import '@fontsource/jua/400.css'
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import './theme/lunch.css'
import './styles/app.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
