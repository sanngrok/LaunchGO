// 단계별 본문. 전부 Astryx 컴포넌트로만 조립합니다.
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Avatar } from '@astryxdesign/core/Avatar'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { MAX_PROPOSALS, MAX_VOTES, MENU_NAME_MAX, type MenuOption, type RoomState } from '../lib/types'

export type Act = (fn: string, args?: Record<string, unknown>) => Promise<void>

const TOKEN_COLORS = ['yellow', 'red', 'green', 'blue', 'purple', 'orange'] as const

/** 참가자 목록 (로비와 참가자 창에서 같이 씁니다) */
export function ParticipantList({ state }: { state: RoomState }) {
  return (
    <VStack gap={2}>
      {state.participants.map((participant) => (
        <HStack key={participant.id} gap={2} vAlign="center" className="pop-in">
          <Avatar name={participant.nickname} size="md" tooltip={false} />
          <StackItem size="fill">
            <Text type="large" maxLines={1}>
              {participant.nickname}
            </Text>
          </StackItem>
          {participant.id === state.room.host_id && <Badge variant="yellow" label="방장" />}
          {participant.id === state.me?.id && <Badge variant="blue" label="나" />}
        </HStack>
      ))}
    </VStack>
  )
}

/** 1단계: 친구를 기다리는 로비 */
export function LobbyPanel({ state, onCopyLink }: { state: RoomState; onCopyLink: () => void }) {
  return (
    <VStack gap={3}>
      <Card variant="yellow" className="pop-in">
        <VStack gap={2} hAlign="center">
          <Text>방 코드</Text>
          <Text type="display-2" hasTabularNumbers className="room-code">
            {state.room.code}
          </Text>
          <Button label="초대 링크 복사" variant="ghost" onClick={onCopyLink} />
        </VStack>
      </Card>
      <Card className="pop-in">
        <VStack gap={3}>
          <Text type="label">참가자 {state.participants.length}명</Text>
          <ParticipantList state={state} />
        </VStack>
      </Card>
    </VStack>
  )
}

/** 2단계: 메뉴 제안. 누가 넣었는지는 보여 주지 않습니다. */
export function ProposePanel({ state, act }: { state: RoomState; act: Act }) {
  const [name, setName] = useState('')
  const used = state.me?.proposals.length ?? 0
  const left = MAX_PROPOSALS - used

  const submit = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    await act('propose_menu', { p_name: trimmed })
    setName('')
  }

  return (
    <VStack gap={3}>
      <Card className="pop-in">
        <VStack gap={2}>
          <HStack gap={2} vAlign="end">
            <StackItem size="fill">
              <TextInput
                label={left > 0 ? `먹고 싶은 메뉴 (${left}개 더 넣을 수 있어요)` : '메뉴를 다 넣었어요'}
                placeholder="예: 김치찌개"
                value={name}
                onChange={(value) => setName(value.slice(0, MENU_NAME_MAX))}
                onEnter={() => void submit().catch(() => undefined)}
                isDisabled={left <= 0}
                enterKeyHint="send"
              />
            </StackItem>
            <Button label="넣기" variant="secondary" clickAction={submit} isDisabled={left <= 0 || !name.trim()} />
          </HStack>
          <Text type="supporting" color="secondary">
            같은 메뉴는 하나로 합쳐져요. 누가 넣었는지는 아무도 몰라요.
          </Text>
        </VStack>
      </Card>

      <Card className="pop-in">
        <VStack gap={2}>
          <Text type="label">후보 {state.options.length}개</Text>
          {state.options.length === 0 ? (
            <Text color="secondary">아직 아무도 안 넣었어요. 첫 메뉴를 넣어 보세요!</Text>
          ) : (
            <HStack gap={1.5} wrap="wrap">
              {state.options.map((option, index) => (
                <StackItem key={option.id} className="pop-in">
                  <Token label={option.name} size="lg" color={TOKEN_COLORS[index % TOKEN_COLORS.length]} />
                </StackItem>
              ))}
            </HStack>
          )}
        </VStack>
      </Card>
    </VStack>
  )
}

/** 3단계: 거부권. 한 사람당 한 장, 후보 하나를 지웁니다. */
export function VetoPanel({ state, act }: { state: RoomState; act: Act }) {
  const [target, setTarget] = useState<MenuOption | null>(null)
  const [isSending, setIsSending] = useState(false)
  const hasUsed = Boolean(state.me?.veto_option_id)
  const remaining = state.options.filter((option) => !option.vetoed).length
  const hasPassed = state.me?.veto_passed === true
  const canDecide = typeof state.participation_count === 'number' && !hasUsed && !hasPassed
  const canVeto = !hasUsed && !hasPassed && remaining > 1

  const confirm = async () => {
    if (!target) return
    setIsSending(true)
    try {
      await act('cast_veto', { p_option_id: target.id })
    } finally {
      setIsSending(false)
      setTarget(null)
    }
  }

  return (
    <Card className="pop-in">
      <VStack gap={2}>
        <Text type="label">
          {hasPassed
            ? '이번 거부권은 패스했어요.'
            : hasUsed
              ? '거부권을 썼어요. 다른 사람들을 기다려요.'
              : remaining > 1
                ? '거부권 1장 남음. 안 써도 괜찮아요.'
                : '후보가 하나만 남아서 더 지울 수 없어요.'}
        </Text>
        {state.options.map((option) => (
          <HStack key={option.id} gap={2} vAlign="center" className="menu-row">
            <StackItem size="fill">
              <Text type="large" maxLines={1} hasStrikethrough={option.vetoed} color={option.vetoed ? 'disabled' : 'primary'}>
                {option.name}
              </Text>
            </StackItem>
            {option.vetoed ? (
              <StackItem className="pop-in">
                <Badge variant="red" label={option.id === state.me?.veto_option_id ? '내가 지움' : '탈락'} />
              </StackItem>
            ) : (
              canVeto && <Button label="절대 싫다" variant="destructive" size="sm" onClick={() => setTarget(option)} />
            )}
          </HStack>
        ))}
        {canDecide && (
          <Button
            label="이번엔 패스"
            variant="ghost"
            clickAction={() => act('cast_veto', { p_option_id: null })}
          />
        )}
      </VStack>
      <AlertDialog
        isOpen={target !== null}
        onOpenChange={(isOpen) => !isOpen && setTarget(null)}
        title={`'${target?.name ?? ''}' 오늘은 절대 싫다?`}
        description="거부권은 한 장뿐이고, 한번 지우면 되돌릴 수 없어요."
        actionLabel="지우기"
        cancelLabel="취소"
        onAction={() => void confirm().catch(() => undefined)}
        isActionLoading={isSending}
      />
    </Card>
  )
}

/** 4단계: 투표. 2표를 나눠 주고, 받은 표만큼 룰렛 칸이 넓어집니다. */
export function VotePanel({ state, act }: { state: RoomState; act: Act }) {
  const myVotes = state.me?.votes ?? {}
  const used = Object.values(myVotes).reduce((sum, count) => sum + count, 0)
  const left = MAX_VOTES - used
  const candidates = state.options.filter((option) => !option.vetoed)

  return (
    <Card className="pop-in">
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Text type="label">{left > 0 ? `남은 표 ${left}개` : '표를 다 썼어요. 바꾸려면 − 로 거두세요.'}</Text>
          <HStack gap={1} aria-hidden="true">
            {Array.from({ length: MAX_VOTES }, (_, index) => (
              <StackItem key={index} className={`vote-pip ${index < left ? 'vote-pip-on' : ''}`} />
            ))}
          </HStack>
        </HStack>
        {candidates.map((option) => {
          const mine = myVotes[option.id] ?? 0
          return (
            <HStack key={option.id} gap={2} vAlign="center" className="menu-row">
              <StackItem size="fill">
                <Text type="large" maxLines={1}>
                  {option.name}
                </Text>
              </StackItem>
              {/* key 가 바뀌면 다시 마운트되어, 표를 받을 때마다 통통 튑니다. */}
              <StackItem key={option.votes} className="pop-in">
                <Badge variant={option.votes > 0 ? 'yellow' : 'neutral'} label={`${option.votes}표`} />
              </StackItem>
              <IconButton
                label={`${option.name}에서 한 표 거두기`}
                icon={<Icon icon={Minus} />}
                variant="ghost"
                size="sm"
                isDisabled={mine <= 0}
                clickAction={() => act('cast_vote', { p_option_id: option.id, p_delta: -1 })}
              />
              <Text type="large" hasTabularNumbers className="vote-count">
                {mine}
              </Text>
              <IconButton
                label={`${option.name}에 한 표 주기`}
                icon={<Icon icon={Plus} />}
                variant="primary"
                size="sm"
                isDisabled={left <= 0}
                clickAction={() => act('cast_vote', { p_option_id: option.id, p_delta: 1 })}
              />
            </HStack>
          )
        })}
      </VStack>
    </Card>
  )
}
