import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { GameTitle, PhaseHeader } from '../components/GameTitle'
import { LobbyPanel, ParticipantList, ProposePanel, VetoPanel, VotePanel, type Act } from '../components/PhasePanels'
import { RouletteWheel } from '../components/RouletteWheel'
import { useRoom, type RoomHandle } from '../hooks/useRoom'
import { revealTime, useSpinStage, type SpinStage } from '../hooks/useSpinStage'
import { errorMessage } from '../lib/backend'
import { burstConfetti } from '../lib/confetti'
import { loadNickname, saveNickname } from '../lib/identity'
import { NICKNAME_MAX, PHASES, type Phase, type RoomState } from '../lib/types'
import { segmentsFromOptions } from '../lib/wheel'

const PHASE_COPY: Record<Phase, { title: string; description: string; next: string }> = {
  lobby: { title: '친구 모으기', description: '링크를 보내고 다 모이면 시작해요', next: '시작하기' },
  propose: { title: '메뉴 제안', description: '먹고 싶은 메뉴를 2개까지 넣어요', next: '거부권 쓰러 가기' },
  veto: { title: '거부권', description: '오늘은 절대 싫은 메뉴 하나를 지워요', next: '투표하러 가기' },
  vote: { title: '투표', description: '2표를 나눠 주세요. 표만큼 칸이 넓어져요', next: '룰렛으로!' },
  spin: { title: '룰렛', description: '모두의 화면에서 같이 돌아가요', next: '돌리기!' },
}

const PARTICIPATION_LABEL = {
  propose: '메뉴 제안 참여',
  veto: '거부권 선택 완료',
  vote: '투표 완료',
} as const

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function Room() {
  const { code = '' } = useParams()
  // 방이 바뀌면 통째로 새로 시작합니다.
  return <RoomScreen key={code} code={code} />
}

function RoomScreen({ code }: { code: string }) {
  const room = useRoom(code)

  if (room.status === 'not_found') {
    return (
      <VStack className="screen" gap={4} vAlign="center">
        <Card className="pop-in">
          <EmptyState
            title="방을 찾을 수 없어요"
            description={`코드 ${code} 인 방이 없거나, 하루가 지나 사라졌어요.`}
            headingLevel={1}
            actions={<Button label="처음으로" variant="primary" href="/" />}
          />
        </Card>
      </VStack>
    )
  }

  if (!room.state) {
    return (
      <VStack className="screen" gap={3} vAlign="center" hAlign="center">
        <Spinner />
        <Text className="on-bg-text">
          {room.status === 'offline' ? '연결이 안 돼요. 다시 시도하는 중…' : '방에 들어가는 중…'}
        </Text>
      </VStack>
    )
  }

  if (!room.state.me) return <JoinScreen room={room} state={room.state} />
  return <GameScreen room={room} state={room.state} />
}

/** 링크로 들어온 사람: 닉네임만 넣고 참가. 진행 중인 방에도 바로 합류합니다. */
function JoinScreen({ room, state }: { room: RoomHandle; state: RoomState }) {
  const showToast = useToast()
  const [nickname, setNickname] = useState(loadNickname)

  const join = async () => {
    const name = nickname.trim()
    if (!name) {
      showToast({ body: '닉네임을 넣어 주세요.', type: 'error', isAutoHide: true, uniqueID: 'room' })
      return
    }
    try {
      await room.join(name)
      saveNickname(name)
    } catch (error) {
      showToast({ body: errorMessage(error), type: 'error', isAutoHide: true, uniqueID: 'room' })
    }
  }

  return (
    <VStack className="screen" gap={4}>
      <VStack gap={1} hAlign="center" className="pop-in">
        <GameTitle>점심 룰렛</GameTitle>
        <Text justify="center" className="on-bg-text">
          방 {state.room.code} · {state.participants.length}명이 기다리고 있어요
        </Text>
      </VStack>
      <Card className="pop-in">
        <VStack gap={3}>
          <TextInput
            label="닉네임"
            placeholder="친구들이 알아볼 이름"
            value={nickname}
            onChange={(value) => setNickname(value.slice(0, NICKNAME_MAX))}
            onEnter={() => void join()}
            autoComplete="nickname"
            enterKeyHint="go"
            size="lg"
            hasAutoFocus
          />
          <Button label="참가하기" variant="primary" size="lg" clickAction={join} />
          {state.room.phase !== 'lobby' && (
            <Text type="supporting" color="secondary" justify="center">
              이미 진행 중이에요. 지금 단계({PHASE_COPY[state.room.phase].title})부터 같이해요.
            </Text>
          )}
        </VStack>
      </Card>
    </VStack>
  )
}

function GameScreen({ room, state }: { room: RoomHandle; state: RoomState }) {
  const showToast = useToast()
  const [isPeopleOpen, setIsPeopleOpen] = useState(false)
  const phase = state.room.phase
  const isHost = state.me?.id === state.room.host_id
  const hostName = state.participants.find((participant) => participant.id === state.room.host_id)?.nickname ?? '방장'
  const stage = useSpinStage(state.spin, room.serverNow)
  // 모션을 줄인 화면에서도 전체 회전이 끝난 뒤 새 게임을 시작할 수 있어요.
  const canStartNewGame = useSpinStage(isHost ? state.spin : null, room.serverNow, 5000) === 'revealed'
  const copy = PHASE_COPY[phase]
  const participationLabel = phase === 'propose' || phase === 'veto' || phase === 'vote'
    ? PARTICIPATION_LABEL[phase]
    : null

  /** 실패하면 토스트로 알려 주는 act */
  const act: Act = async (fn, args) => {
    try {
      await room.act(fn, args)
    } catch (error) {
      showToast({ body: errorMessage(error), type: 'error', isAutoHide: true, uniqueID: 'room' })
      throw error
    }
  }
  const quietly = (promise: Promise<void>) => promise.catch(() => undefined)

  const copyLink = async () => {
    const link = `${window.location.origin}/room/${state.room.code}`
    const ok = await copyText(link)
    showToast({
      body: ok ? '초대 링크를 복사했어요. 친구에게 보내 주세요!' : `복사가 막혀 있어요. 주소를 직접 보내 주세요: ${link}`,
      uniqueID: 'room',
    })
  }

  // 새 참가자가 들어오면 알려 줍니다.
  const knownIds = useRef(new Set(state.participants.map((participant) => participant.id)))
  useEffect(() => {
    for (const participant of state.participants) {
      if (knownIds.current.has(participant.id)) continue
      knownIds.current.add(participant.id)
      showToast({ body: `${participant.nickname} 님이 들어왔어요`, uniqueID: `join-${participant.id}`, autoHideDuration: 2500 })
    }
  }, [state.participants, showToast])

  // 결과가 공개되는 순간 색종이. 한참 지난 결과를 새로고침으로 다시 볼 때는 터뜨리지 않습니다.
  const celebrated = useRef('')
  useEffect(() => {
    if (stage !== 'revealed' || !state.spin) return
    const key = `${state.spin.round}:${state.spin.started_at}`
    if (celebrated.current === key) return
    celebrated.current = key
    if (room.serverNow() - revealTime(state.spin) < 3000) burstConfetti()
  }, [stage, state.spin, room])

  const candidates = segmentsFromOptions(state.options)
  const stepNumber = PHASES.indexOf(phase) + 1
  const canAdvance = phase !== 'propose' || state.options.length >= 2

  return (
    <VStack className="screen" gap={3}>
      <VStack hAlign="center" gap={1}>
        <Button
          className="chip"
          variant="ghost"
          size="sm"
          label={`방 ${state.room.code} · ${state.participants.length}명 참가`}
          tooltip="참가자와 초대 링크 보기"
          onClick={() => setIsPeopleOpen(true)}
        />
        <Text type="supporting" className="on-bg-text">
          {stepNumber} / {PHASES.length} 단계
        </Text>
      </VStack>

      <PhaseHeader title={copy.title} description={copy.description} />
      {participationLabel && typeof state.participation_count === 'number' && (
        <Text role="status" justify="center" className="waiting-pill">
          {state.participants.length}명 중 {state.participation_count}명 {participationLabel}
        </Text>
      )}

      {phase !== 'lobby' && (
        <RouletteWheel
          segments={candidates}
          spin={state.spin}
          serverNow={room.serverNow}
          size={phase === 'spin' ? 'lg' : 'sm'}
        />
      )}

      {phase === 'lobby' && <LobbyPanel state={state} onCopyLink={() => void copyLink()} />}
      {phase === 'propose' && <ProposePanel state={state} act={act} />}
      {phase === 'veto' && <VetoPanel state={state} act={act} />}
      {phase === 'vote' && <VotePanel state={state} act={act} />}
      {phase === 'spin' && <SpinPanel state={state} stage={stage} act={act} canStartNewGame={canStartNewGame} />}

      {/* 화면 아래에 붙는 메인 버튼. 단계 전환과 돌리기는 방장만 합니다. */}
      {!(phase === 'spin' && stage !== 'waiting') && (
        <VStack className="bottom-bar" gap={1}>
          {isHost ? (
            <>
              <Button
                label={copy.next}
                variant="primary"
                size="lg"
                isDisabled={!canAdvance}
                clickAction={() =>
                  quietly(phase === 'spin' ? act('spin_wheel') : act('advance_phase', { p_from: phase }))
                }
              />
              {!canAdvance && (
                <Text type="supporting" justify="center" className="on-bg-text">
                  메뉴가 2개 이상 모이면 넘어갈 수 있어요
                </Text>
              )}
            </>
          ) : (
            <Text justify="center" className="waiting-pill">
              {phase === 'spin' ? `${hostName} 님이 룰렛을 돌리길 기다리는 중…` : `${hostName} 님이 다음으로 넘기길 기다리는 중…`}
            </Text>
          )}
        </VStack>
      )}

      <Dialog isOpen={isPeopleOpen} onOpenChange={setIsPeopleOpen} width="min(92vw, 400px)">
        <DialogHeader title={`방 ${state.room.code}`} subtitle={`${state.participants.length}명 참가 중`} onOpenChange={setIsPeopleOpen} />
        <VStack gap={3} padding={3}>
          <ParticipantList state={state} />
          <Button label="초대 링크 복사" variant="secondary" onClick={() => void copyLink()} />
        </VStack>
      </Dialog>
    </VStack>
  )
}

/** 5단계: 룰렛과 결과. 재도전은 과반이 동의할 때 딱 한 번. */
function SpinPanel({ state, stage, act, canStartNewGame }: {
  state: RoomState
  stage: SpinStage
  act: Act
  canStartNewGame: boolean
}) {
  const [isNewGameOpen, setIsNewGameOpen] = useState(false)
  const [isStarting, setIsStarting] = useState(false)

  if (stage === 'waiting') {
    return state.room.respin_used ? (
      <Text justify="center" className="on-bg-text pop-in">
        재도전! 이번이 진짜 마지막이에요.
      </Text>
    ) : null
  }

  if (stage === 'spinning' || !state.spin) {
    return (
      <Text type="large" justify="center" className="on-bg-text pop-in">
        두구두구두구…
      </Text>
    )
  }

  const winner = state.spin.segments[state.spin.winner_index]
  const { agreed, declined, needed, decline_needed: declineNeeded } = state.respin
  const choice = state.me?.respin_choice ?? null
  const vote = (agree: boolean) => act('vote_respin', { p_agree: agree }).catch(() => undefined)

  const startNewGame = async () => {
    setIsStarting(true)
    try {
      await act('start_new_game', { p_spin_round: state.room.spin_round })
      setIsNewGameOpen(false)
    } finally {
      setIsStarting(false)
    }
  }

  return (
    <VStack gap={3}>
      <Card className="result-card" elevation="high">
        <VStack gap={1} hAlign="center">
          <Badge variant="yellow" label="당첨!" />
          <Text type="display-1" justify="center" className="result-name" role="status">
            {winner?.name}
          </Text>
          <Text color="secondary" justify="center">
            오늘 점심은 이걸로!
          </Text>
        </VStack>
      </Card>

      {state.room.respin_used ? (
        <Text justify="center" className="on-bg-text">
          재도전은 이미 썼어요. 맛있게 드세요!
        </Text>
      ) : state.room.respin_closed ? (
        <Text justify="center" className="on-bg-text pop-in">
          재도전 없이 이대로 확정! 맛있게 드세요!
        </Text>
      ) : (
        // 둘 중 하나를 고릅니다. 고른 쪽은 눌린 채로 두고, 결론이 나기 전에는 반대쪽으로 바꿀 수 있습니다.
        <VStack gap={2} className="pop-in">
          <Button
            label={choice === 'agree' ? `재도전에 동의했어요 (${agreed}/${needed}명)` : `재도전하자! (${agreed}/${needed}명 동의)`}
            variant="secondary"
            isDisabled={choice === 'agree'}
            clickAction={() => vote(true)}
          />
          <Button
            label={
              choice === 'decline'
                ? `재도전 안 하기로 했어요 (${declined}/${declineNeeded}명)`
                : `재도전 안 함 (${declined}/${declineNeeded}명)`
            }
            variant="ghost"
            isDisabled={choice === 'decline'}
            clickAction={() => vote(false)}
          />
          <Text type="supporting" justify="center" className="on-bg-text">
            과반이 동의하면 딱 한 번 다시 돌려요. 절반 이상이 안 한다고 하면 이대로 확정돼요.
          </Text>
        </VStack>
      )}
      {canStartNewGame && state.participation_count === null && (
        <>
          <Button label="같은 멤버로 새 게임" variant="ghost" onClick={() => setIsNewGameOpen(true)} />
          <AlertDialog
            isOpen={isNewGameOpen}
            onOpenChange={setIsNewGameOpen}
            title="같은 멤버로 새 게임을 시작할까요?"
            description="방 링크와 닉네임은 그대로예요. 현재 결과와 후보를 지우고 메뉴 제안부터 다시 시작해요."
            actionLabel="새 게임 시작"
            cancelLabel="취소"
            onAction={() => void startNewGame().catch(() => undefined)}
            isActionLoading={isStarting}
          />
        </>
      )}
    </VStack>
  )
}
