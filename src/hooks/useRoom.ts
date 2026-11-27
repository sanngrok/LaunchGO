// 방 하나의 상태를 서버와 맞춰 두는 훅.
//   * 변화 알림(Realtime)을 받으면 get_room 으로 전체 상태를 다시 읽습니다.
//   * 알림을 놓쳤을 때를 대비해 몇 초마다 한 번씩도 읽습니다.
//   * 서버 시각과 내 기기 시각의 차이를 재서, 모든 화면이 같은 순간에 룰렛을 돌리게 합니다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, BackendError } from '../lib/backend'
import { clearMembership, loadMembership, saveMembership } from '../lib/identity'
import type { Membership, RoomState } from '../lib/types'

const POLL_INTERVAL_MS = 4000

export type RoomStatus = 'loading' | 'ready' | 'not_found' | 'offline'

export type RoomHandle = {
  status: RoomStatus
  state: RoomState | null
  /** 서버 기준 현재 시각 (epoch ms) */
  serverNow: () => number
  join: (nickname: string) => Promise<void>
  /** 참가자 본인 확인이 필요한 RPC 를 부릅니다. 실패하면 BackendError 를 던집니다. */
  act: (fn: string, args?: Record<string, unknown>) => Promise<void>
}

export function useRoom(code: string): RoomHandle {
  const [status, setStatus] = useState<RoomStatus>('loading')
  const [state, setState] = useState<RoomState | null>(null)
  const membershipRef = useRef<Membership | null>(loadMembership(code))
  const versionRef = useRef(0)
  const clockRef = useRef({ offset: 0, roundTrip: Infinity })

  const apply = useCallback((next: RoomState, sentAt: number, receivedAt: number) => {
    // 왕복 시간이 가장 짧았던 응답이 가장 정확한 시각 차이를 줍니다.
    const roundTrip = receivedAt - sentAt
    if (roundTrip <= clockRef.current.roundTrip) {
      clockRef.current = { offset: next.server_now - (sentAt + receivedAt) / 2, roundTrip }
    }
    // 늦게 도착한 옛 응답이 새 상태를 덮어쓰지 않게 합니다.
    if (next.room.version < versionRef.current) return
    versionRef.current = next.room.version
    setState(next)
    setStatus('ready')
  }, [])

  const call = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      if (!backend) throw new BackendError('UNKNOWN')
      const sentAt = Date.now()
      const next = await backend.rpc<RoomState>(fn, args)
      apply(next, sentAt, Date.now())
    },
    [apply],
  )

  const goneRef = useRef(false)
  const refresh = useCallback(async () => {
    // 없는 방은 다시 묻지 않습니다.
    if (goneRef.current) return
    const membership = membershipRef.current
    try {
      await call('get_room', {
        p_code: code,
        p_pid: membership?.participant_id ?? null,
        p_token: membership?.token ?? null,
      })
    } catch (error) {
      if (error instanceof BackendError && error.code === 'ROOM_NOT_FOUND') {
        goneRef.current = true
        clearMembership(code)
        setStatus('not_found')
      } else {
        // 이미 받은 상태가 있으면 화면은 그대로 두고 다음 시도를 기다립니다.
        setStatus((current) => (current === 'ready' ? current : 'offline'))
      }
    }
  }, [call, code])

  useEffect(() => {
    if (!backend) return
    // 서버 상태를 가져와 맞추는 것이 이 effect 의 일입니다.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const unsubscribe = backend.subscribe(code, () => void refresh())
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_INTERVAL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsubscribe()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [code, refresh])

  const join = useCallback(
    async (nickname: string) => {
      if (!backend) throw new BackendError('UNKNOWN')
      const membership = await backend.rpc<Membership>('join_room', { p_code: code, p_nickname: nickname })
      membershipRef.current = membership
      saveMembership(membership)
      await refresh()
    },
    [code, refresh],
  )

  const act = useCallback(
    async (fn: string, args: Record<string, unknown> = {}) => {
      const membership = membershipRef.current
      if (!membership) throw new BackendError('NOT_A_MEMBER')
      await call(fn, { p_code: code, p_pid: membership.participant_id, p_token: membership.token, ...args })
    },
    [call, code],
  )

  const serverNow = useCallback(() => Date.now() + clockRef.current.offset, [])

  return { status, state, serverNow, join, act }
}
