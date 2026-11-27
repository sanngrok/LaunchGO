import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Divider } from '@astryxdesign/core/Divider'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GameTitle } from '../components/GameTitle'
import { RouletteWheel } from '../components/RouletteWheel'
import { backend, errorMessage } from '../lib/backend'
import { loadNickname, saveMembership, saveNickname } from '../lib/identity'
import { NICKNAME_MAX, type Membership, type Segment } from '../lib/types'

const SAMPLE_MENUS: Segment[] = ['김치찌개', '돈까스', '쌀국수', '제육볶음', '마라탕', '초밥'].map((name) => ({
  id: name,
  name,
  weight: 1,
}))

export function Home() {
  const navigate = useNavigate()
  const showToast = useToast()
  const [nickname, setNickname] = useState(loadNickname)
  const [code, setCode] = useState('')
  const serverNow = useCallback(() => Date.now(), [])

  const createRoom = async () => {
    const name = nickname.trim()
    if (!name) {
      showToast({ body: '닉네임을 먼저 넣어 주세요.', type: 'error', isAutoHide: true, uniqueID: 'home' })
      return
    }
    try {
      const membership = await backend!.rpc<Membership>('create_room', { p_nickname: name })
      saveMembership(membership)
      saveNickname(name)
      navigate(`/room/${membership.code}`)
    } catch (error) {
      showToast({ body: errorMessage(error), type: 'error', isAutoHide: true, uniqueID: 'home' })
    }
  }

  const enterRoom = () => {
    if (code.length !== 4) {
      showToast({ body: '방 코드는 숫자 4자리예요.', type: 'error', isAutoHide: true, uniqueID: 'home' })
      return
    }
    navigate(`/room/${code}`)
  }

  return (
    <VStack className="screen" gap={4}>
      <VStack gap={1} hAlign="center" className="pop-in">
        <GameTitle>점심 룰렛</GameTitle>
        <Text justify="center" className="on-bg-text">
          링크 하나로 같이 정하는 오늘의 점심
        </Text>
      </VStack>

      <RouletteWheel segments={SAMPLE_MENUS} spin={null} serverNow={serverNow} size="sm" />

      <Card className="pop-in">
        <VStack gap={3}>
          <TextInput
            label="닉네임"
            placeholder="친구들이 알아볼 이름"
            value={nickname}
            onChange={(value) => setNickname(value.slice(0, NICKNAME_MAX))}
            onEnter={() => void createRoom()}
            autoComplete="nickname"
            enterKeyHint="go"
            size="lg"
          />
          <Button label="방 만들기" variant="primary" size="lg" clickAction={createRoom} />
          <Divider />
          <HStack gap={2} vAlign="end">
            <StackItem size="fill">
              <TextInput
                label="받은 방 코드로 들어가기"
                placeholder="숫자 4자리"
                value={code}
                onChange={(value) => setCode(value.replace(/\D/g, '').slice(0, 4))}
                onEnter={enterRoom}
                inputMode="numeric"
                enterKeyHint="go"
              />
            </StackItem>
            <Button label="입장" variant="secondary" onClick={enterRoom} />
          </HStack>
        </VStack>
      </Card>
    </VStack>
  )
}
