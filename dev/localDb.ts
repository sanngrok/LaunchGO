// 로컬 개발용 인메모리 Postgres(PGlite).
// supabase/schema.sql 을 그대로 실행하므로, 로컬에서 도는 게임 규칙은
// Supabase 에 올라가는 SQL 과 같은 코드입니다.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const SCHEMA_PATH = fileURLToPath(new URL('../supabase/schema.sql', import.meta.url))

// 클라이언트가 부를 수 있는 RPC 와 인자 이름. schema.sql 의 grant 목록과 같아야 합니다.
export const RPC_ARGS: Record<string, readonly string[]> = {
  get_room: ['p_code', 'p_pid', 'p_token'],
  create_room: ['p_nickname'],
  join_room: ['p_code', 'p_nickname'],
  advance_phase: ['p_code', 'p_pid', 'p_token', 'p_from'],
  propose_menu: ['p_code', 'p_pid', 'p_token', 'p_name'],
  cast_veto: ['p_code', 'p_pid', 'p_token', 'p_option_id'],
  cast_vote: ['p_code', 'p_pid', 'p_token', 'p_option_id', 'p_delta'],
  spin_wheel: ['p_code', 'p_pid', 'p_token'],
  start_new_game: ['p_code', 'p_pid', 'p_token', 'p_spin_round'],
  vote_respin: ['p_code', 'p_pid', 'p_token', 'p_agree'],
  agree_respin: ['p_code', 'p_pid', 'p_token'], // 이전 버전 앱이 부르던 이름
}

export type LocalDb = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>
  close: () => Promise<void>
}

export async function createLocalDb(): Promise<LocalDb> {
  const db = new PGlite()
  // Supabase 에는 원래 있는 것들. 로컬에서만 미리 만들어 둡니다.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create publication supabase_realtime;
  `)
  await db.exec(readFileSync(SCHEMA_PATH, 'utf8'))

  return {
    async rpc(fn, args) {
      const names = RPC_ARGS[fn]
      if (!names) throw new Error(`UNKNOWN_RPC:${fn}`)
      const given = names.filter((name) => args[name] !== undefined)
      const sql = `select public.${fn}(${given.map((name, i) => `${name} => $${i + 1}`).join(', ')}) as result`
      const res = await db.query<{ result: unknown }>(
        sql,
        given.map((name) => args[name]),
      )
      return res.rows[0]?.result
    },
    close: () => db.close(),
  }
}
