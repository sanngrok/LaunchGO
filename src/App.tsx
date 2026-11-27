import { Banner } from '@astryxdesign/core/Banner'
import { Text } from '@astryxdesign/core/Text'
import { Theme } from '@astryxdesign/core/theme'
import { ToastViewport } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { GameTitle } from './components/GameTitle'
import { backend } from './lib/backend'
import { Home } from './pages/Home'
import { Room } from './pages/Room'
import { lunchTheme } from './theme/lunch'

/** 배포했는데 Supabase 키가 없을 때 보이는 안내 */
function SetupNeeded() {
  return (
    <VStack className="screen" gap={4} vAlign="center">
      <GameTitle>점심 룰렛</GameTitle>
      <Banner
        status="warning"
        title="Supabase 연결 정보가 없어요"
        description="환경 변수 VITE_SUPABASE_URL 과 VITE_SUPABASE_ANON_KEY 를 넣고 다시 배포해 주세요."
      >
        <Text>자세한 순서는 저장소의 README 에 있어요.</Text>
      </Banner>
    </VStack>
  )
}

export default function App() {
  return (
    // 다크 모드는 만들지 않고 이 한 가지 테마로 고정합니다.
    <Theme theme={lunchTheme} mode="light">
      {/* 토스트는 위쪽에 띄워서 화면 아래의 메인 버튼을 가리지 않게 합니다. */}
      <ToastViewport position="topEnd" maxVisible={2}>
        <VStack className="app-bg">
          {backend ? (
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/room/:code" element={<Room />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          ) : (
            <SetupNeeded />
          )}
        </VStack>
      </ToastViewport>
    </Theme>
  )
}
