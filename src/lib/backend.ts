// 서버와 이야기하는 유일한 창구.
//   * Supabase 키가 있으면 Supabase(RPC + Realtime)
//   * 키가 없고 개발 서버면 내장 로컬 DB (dev/localBackendPlugin.ts)
//   * 둘 다 아니면 null → 화면에 설정 안내를 띄웁니다
import { createClient } from '@supabase/supabase-js'

export type Backend = {
  mode: 'supabase' | 'local'
  /** schema.sql 의 RPC 함수를 호출합니다. 실패하면 BackendError 를 던집니다. */
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T>
  /** 방에 변화가 생길 때마다 onChange 를 부릅니다. 반환값은 구독 해제 함수입니다. */
  subscribe: (code: string, onChange: () => void) => () => void
}

/** code 는 SQL 의 raise exception 메시지 (예: 'NICKNAME_TAKEN') */
export class BackendError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

const ERROR_MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: '방을 찾을 수 없어요. 코드를 다시 확인해 주세요.',
  ROOM_FULL: '방이 가득 찼어요. (최대 20명)',
  NOT_A_MEMBER: '이 방의 참가자가 아니에요. 다시 입장해 주세요.',
  NOT_HOST: '방장만 할 수 있어요.',
  BAD_NICKNAME: '닉네임은 1~10자로 넣어 주세요.',
  NICKNAME_TAKEN: '이미 쓰고 있는 닉네임이에요.',
  WRONG_PHASE: '단계가 이미 넘어갔어요.',
  NEED_MORE_OPTIONS: '메뉴가 2개 이상 있어야 다음으로 갈 수 있어요.',
  BAD_MENU_NAME: '메뉴 이름은 1~12자로 넣어 주세요.',
  PROPOSAL_LIMIT: '메뉴는 2개까지만 넣을 수 있어요.',
  ALREADY_PROPOSED: '이미 넣은 메뉴예요.',
  TOO_MANY_OPTIONS: '후보가 너무 많아요. (최대 24개)',
  VETO_USED: '거부권 선택을 이미 마쳤어요.',
  ALREADY_VETOED: '이미 지워진 메뉴예요.',
  OPTION_NOT_FOUND: '없는 메뉴예요.',
  LAST_OPTION: '마지막 남은 메뉴는 지울 수 없어요.',
  VOTE_LIMIT: '표를 다 썼어요. (2표)',
  NO_VOTE_TO_REMOVE: '거둘 표가 없어요.',
  NO_OPTIONS: '돌릴 메뉴가 없어요.',
  RESPIN_USED: '재도전은 한 번만 할 수 있어요.',
  RESPIN_CLOSED: '재도전 없이 이대로 확정됐어요.',
  TOO_EARLY: '룰렛이 멈춘 뒤에 눌러 주세요.',
  NO_FREE_CODE: '지금은 방을 만들 수 없어요. 잠시 뒤에 다시 해 주세요.',
}

export function errorMessage(error: unknown): string {
  if (error instanceof BackendError) {
    return ERROR_MESSAGES[error.code] ?? '문제가 생겼어요. 잠시 뒤에 다시 해 주세요.'
  }
  return '연결이 불안정해요. 잠시 뒤에 다시 해 주세요.'
}

/** 'ERROR: NOT_HOST' 같은 메시지에서 코드만 꺼냅니다. */
function toBackendError(message: string | undefined): BackendError {
  const match = /[A-Z][A-Z_]{2,}/.exec(message ?? '')
  return new BackendError(match && match[0] in ERROR_MESSAGES ? match[0] : 'UNKNOWN')
}

function createSupabaseBackend(url: string, key: string): Backend {
  const client = createClient(url, key, { auth: { persistSession: false } })
  return {
    mode: 'supabase',
    async rpc<T>(fn: string, args: Record<string, unknown>) {
      const { data, error } = await client.rpc(fn, args)
      if (error) throw toBackendError(error.message)
      return data as T
    },
    subscribe(code, onChange) {
      // rooms.version 은 방 안의 무엇이든 바뀌면 올라갑니다. 그 한 줄만 지켜봅니다.
      const channel = client
        .channel(`room-${code}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `code=eq.${code}` }, () =>
          onChange(),
        )
        .subscribe((status) => {
          // 처음 연결됐거나 끊겼다 다시 붙었을 때, 그 사이 놓친 변화를 따라잡습니다.
          if (status === 'SUBSCRIBED') onChange()
        })
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
}

function createLocalBackend(): Backend {
  return {
    mode: 'local',
    async rpc<T>(fn: string, args: Record<string, unknown>) {
      const response = await fetch(`/__local/rpc/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      })
      const body = (await response.json()) as { data?: T; error?: { message: string } }
      if (body.error) throw toBackendError(body.error.message)
      return body.data as T
    },
    subscribe(_code, onChange) {
      const source = new EventSource('/__local/events')
      source.onmessage = () => onChange()
      return () => source.close()
    },
  }
}

function createBackend(): Backend | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key) return createSupabaseBackend(url, key)
  if (import.meta.env.DEV) return createLocalBackend()
  return null
}

export const backend = createBackend()
