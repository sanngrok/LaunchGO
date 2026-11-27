import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { ReactNode } from 'react'

/** 흰 글자에 남색 외곽선을 두른 큰 제목 */
export function GameTitle({ children, size = 'lg' }: { children: ReactNode; size?: 'md' | 'lg' }) {
  return (
    <Heading level={1} justify="center" className={`game-title game-title-${size}`}>
      {children}
    </Heading>
  )
}

/** 단계 제목 + 한 줄 설명 */
export function PhaseHeader({ title, description }: { title: string; description: string }) {
  return (
    // key 가 바뀌면 다시 마운트되어 통통 튀는 등장 애니메이션이 재생됩니다.
    <VStack key={title} gap={1} hAlign="center" className="pop-in">
      <GameTitle size="md">{title}</GameTitle>
      <Text justify="center" className="on-bg-text">
        {description}
      </Text>
    </VStack>
  )
}
