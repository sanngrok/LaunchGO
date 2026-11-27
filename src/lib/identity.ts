// 로그인이 없으므로, 방마다 받은 참가자 id 와 비밀 토큰을 localStorage 에 넣어 둡니다.
// 새로고침하거나 링크로 다시 들어와도 같은 사람으로 복귀합니다.
import type { Membership } from './types'

const KEY_PREFIX = 'lunch-roulette:room:'
const NICKNAME_KEY = 'lunch-roulette:nickname'

export function loadMembership(code: string): Membership | null {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + code)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Membership>
    if (parsed.code === code && parsed.participant_id && parsed.token) return parsed as Membership
  } catch {
    // 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서는 매번 새로 입장하게 됩니다.
  }
  return null
}

export function saveMembership(membership: Membership): void {
  try {
    localStorage.setItem(KEY_PREFIX + membership.code, JSON.stringify(membership))
  } catch {
    // 위와 같음
  }
}

export function clearMembership(code: string): void {
  try {
    localStorage.removeItem(KEY_PREFIX + code)
  } catch {
    // 위와 같음
  }
}

/** 마지막으로 쓴 닉네임을 다음 입장 때 미리 채워 줍니다. */
export function loadNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname)
  } catch {
    // 위와 같음
  }
}
