// DB(RPC)가 돌려주는 방 상태. supabase/schema.sql 의 get_room 과 같은 모양입니다.

export type Phase = 'lobby' | 'propose' | 'veto' | 'vote' | 'spin'

export const PHASES: readonly Phase[] = ['lobby', 'propose', 'veto', 'vote', 'spin']

export type Participant = { id: string; nickname: string }

export type MenuOption = { id: string; name: string; vetoed: boolean; votes: number }

/** 룰렛의 한 칸. weight = 1 + 득표수 */
export type Segment = { id: string; name: string; weight: number }

/** 한 번 뽑혀 DB 에 저장된 룰렛 결과. 모든 클라이언트가 이 값으로 같은 애니메이션을 재생합니다. */
export type Spin = {
  round: number
  /** 회전이 시작되는 서버 시각 (epoch ms) */
  started_at: number
  winner_index: number
  /** 당첨 칸 안에서 멈추는 위치 (0~1) */
  offset: number
  segments: Segment[]
}

export type Me = {
  id: string
  /** 내가 제안한 후보 id (최대 2개) */
  proposals: string[]
  veto_option_id: string | null
  /** 후보 id → 내가 준 표 수 */
  votes: Record<string, number>
  respin_agreed: boolean
}

export type RoomState = {
  server_now: number
  room: {
    code: string
    phase: Phase
    host_id: string
    version: number
    spin_round: number
    respin_used: boolean
  }
  spin: Spin | null
  participants: Participant[]
  options: MenuOption[]
  respin: { agreed: number; needed: number }
  /** 이 방의 참가자가 아니면 null */
  me: Me | null
}

export type Membership = { code: string; participant_id: string; token: string }

export const MAX_PROPOSALS = 2
export const MAX_VOTES = 3
export const NICKNAME_MAX = 10
export const MENU_NAME_MAX = 12
