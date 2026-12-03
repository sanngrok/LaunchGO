// 저장된 룰렛 결과(spin)와 서버 시각으로 "지금 화면이 어느 순간인지"를 알려 줍니다.
// 결과는 이미 DB 에 있고, 여기서는 그 결과를 언제 보여 줄지만 정합니다.
import { useEffect, useState } from 'react'
import type { Spin } from '../lib/types'
import { REVEAL_DELAY_MS, SPIN_DURATION_MS } from '../lib/wheel'

/** waiting: 아직 안 돌림 / spinning: 도는 중 / revealed: 멈추고 결과 공개 */
export type SpinStage = 'waiting' | 'spinning' | 'revealed'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 이 기기에서 결과가 공개되는 서버 시각 */
export function revealTime(spin: Spin, minimumDelay = 0): number {
  // 모션을 줄인 화면은 회전 없이 바로 결과로 넘어갑니다.
  const duration = prefersReducedMotion() ? 0 : SPIN_DURATION_MS
  return spin.started_at + Math.max(minimumDelay, duration + REVEAL_DELAY_MS)
}

export function useSpinStage(spin: Spin | null, serverNow: () => number, minimumDelay = 0): SpinStage {
  // 타이머가 울리면 "이 결과는 공개됐다"고 적어 두고 다시 그립니다.
  const [revealedKey, setRevealedKey] = useState('')
  const key = spin ? `${spin.round}:${spin.started_at}:${minimumDelay}` : ''

  useEffect(() => {
    if (!spin) return
    const timer = window.setTimeout(() => setRevealedKey(key), Math.max(0, revealTime(spin, minimumDelay) - serverNow()) + 20)
    return () => window.clearTimeout(timer)
    // key 가 spin 의 내용을 대표합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serverNow])

  if (!spin) return 'waiting'
  // 이미 끝난 결과(새로고침, 늦게 입장)는 타이머를 기다리지 않고 바로 공개합니다.
  return revealedKey === key || serverNow() >= revealTime(spin, minimumDelay) ? 'revealed' : 'spinning'
}
