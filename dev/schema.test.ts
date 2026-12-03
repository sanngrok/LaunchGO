// supabase/schema.sql 의 게임 규칙을 PGlite 에서 처음부터 끝까지 돌려 보는 테스트.
// 실행: npm run test:sql
import assert from 'node:assert/strict'
import { createLocalDb } from './localDb.ts'

type State = {
  room: {
    code: string
    phase: string
    host_id: string
    version: number
    spin_round: number
    respin_used: boolean
    respin_closed: boolean
  }
  spin: null | {
    started_at: number
    winner_index: number
    offset: number
    segments: { id: string; name: string; weight: number }[]
  }
  participants: { id: string; nickname: string }[]
  options: { id: string; name: string; vetoed: boolean; votes: number }[]
  participation_count: number | null
  respin: { agreed: number; declined: number; needed: number; decline_needed: number }
  me: null | {
    id: string
    proposals: string[]
    veto_option_id: string | null
    veto_passed: boolean
    votes: Record<string, number>
    respin_choice: 'agree' | 'decline' | null
  }
}
type Member = { code: string; participant_id: string; token: string }

const db = await createLocalDb()
const call = <T = State>(fn: string, args: Record<string, unknown>) => db.rpc(fn, args) as Promise<T>
const as = (m: Member) => ({ p_code: m.code, p_pid: m.participant_id, p_token: m.token })
const fails = async (promise: Promise<unknown>, code: string) => {
  await assert.rejects(promise, (error: Error) => {
    assert.match(error.message, new RegExp(code))
    return true
  })
}

let passed = 0
const step = async (name: string, run: () => Promise<void>) => {
  await run()
  passed += 1
  console.log(`  ok  ${name}`)
}

let host!: Member
let b!: Member
let c!: Member
let state!: State
let optionIds: Record<string, string> = {}

await step('방 만들기: 4자리 코드, 만든 사람이 방장', async () => {
  host = await call<Member>('create_room', { p_nickname: ' 상록 ' })
  assert.match(host.code, /^\d{4}$/)
  state = await call('get_room', as(host))
  assert.equal(state.room.phase, 'lobby')
  assert.equal(state.room.host_id, host.participant_id)
  assert.equal(state.participants[0].nickname, '상록')
  assert.equal(state.me?.id, host.participant_id)
})

await step('입장: 닉네임 중복/빈 닉네임/없는 방은 거절', async () => {
  b = await call<Member>('join_room', { p_code: host.code, p_nickname: '민지' })
  await fails(call('join_room', { p_code: host.code, p_nickname: '민지' }), 'NICKNAME_TAKEN')
  await fails(call('join_room', { p_code: host.code, p_nickname: '   ' }), 'BAD_NICKNAME')
  await fails(call('join_room', { p_code: 'nope', p_nickname: '누구' }), 'ROOM_NOT_FOUND')
  state = await call('get_room', as(b))
  assert.equal(state.participants.length, 2)
})

await step('토큰이 틀리면 본인으로 인정하지 않음', async () => {
  const wrong = { ...as(b), p_token: host.token }
  const viewed = await call('get_room', wrong)
  assert.equal(viewed.me, null)
  await fails(call('propose_menu', { ...wrong, p_name: '김밥' }), 'NOT_A_MEMBER')
})

await step('단계 전환은 방장만, 두 번 눌러도 한 단계만', async () => {
  await fails(call('advance_phase', { ...as(b), p_from: 'lobby' }), 'NOT_HOST')
  const [first, second] = await Promise.all([
    call('advance_phase', { ...as(host), p_from: 'lobby' }),
    call('advance_phase', { ...as(host), p_from: 'lobby' }),
  ])
  assert.equal(first.room.phase, 'propose')
  assert.equal(second.room.phase, 'propose')
})

await step('메뉴 제안: 1인 2개, 같은 메뉴는 합침, 제안자는 본인만 앎', async () => {
  await call('propose_menu', { ...as(host), p_name: '김치찌개' })
  await call('propose_menu', { ...as(host), p_name: '돈까스' })
  await fails(call('propose_menu', { ...as(host), p_name: '냉면' }), 'PROPOSAL_LIMIT')
  await fails(call('advance_phase', { ...as(b), p_from: 'propose' }), 'NOT_HOST')
  await call('propose_menu', { ...as(b), p_name: ' 김치 찌개 ' })
  await fails(call('propose_menu', { ...as(b), p_name: '김치찌개' }), 'ALREADY_PROPOSED')
  state = await call('propose_menu', { ...as(b), p_name: '쌀국수' })
  assert.deepEqual(state.options.map((o) => o.name), ['김치찌개', '돈까스', '쌀국수'])
  assert.equal(state.me?.proposals.length, 2)
  assert.equal(state.participation_count, 2)
  assert.ok(!JSON.stringify(state.options).includes(b.participant_id))
  optionIds = Object.fromEntries(state.options.map((o) => [o.name, o.id]))
})

await step('중간 입장: 진행 중인 단계에 바로 합류', async () => {
  c = await call<Member>('join_room', { p_code: host.code, p_nickname: '준호' })
  state = await call('propose_menu', { ...as(c), p_name: '마라탕' })
  assert.equal(state.room.phase, 'propose')
  assert.equal(state.options.length, 4)
  assert.equal(state.participation_count, 3)
  optionIds['마라탕'] = state.options[3].id
})

await step('거부권: 1인 1장, 이미 지워진 후보는 못 지움', async () => {
  await fails(call('cast_veto', { ...as(host), p_option_id: optionIds['돈까스'] }), 'WRONG_PHASE')
  await call('advance_phase', { ...as(host), p_from: 'propose' })
  await call('cast_veto', { ...as(host), p_option_id: optionIds['마라탕'] })
  await fails(call('cast_veto', { ...as(host), p_option_id: optionIds['돈까스'] }), 'VETO_USED')
  await fails(call('cast_veto', { ...as(b), p_option_id: optionIds['마라탕'] }), 'ALREADY_VETOED')
  state = await call('get_room', as(b))
  assert.equal(state.options.find((o) => o.name === '마라탕')?.vetoed, true)
  assert.equal(state.me?.veto_option_id, null)
  assert.equal(state.participation_count, 1)
  state = await call('cast_veto', { ...as(b), p_option_id: null })
  assert.equal(state.me?.veto_passed, true)
  assert.equal(state.participation_count, 2)
  assert.equal(state.options.filter((option) => option.vetoed).length, 1)
  await fails(call('cast_veto', { ...as(b), p_option_id: optionIds['돈까스'] }), 'VETO_USED')
  assert.equal((await call('get_room', as(c))).me?.veto_passed, false)
})

await step('투표: 1인 2표, 거둘 수 있음, 지워진 후보엔 못 줌', async () => {
  await call('advance_phase', { ...as(host), p_from: 'veto' })
  await fails(call('cast_vote', { ...as(b), p_option_id: optionIds['마라탕'], p_delta: 1 }), 'OPTION_NOT_FOUND')
  const voteForSoup = (p_delta: number) => call('cast_vote', { ...as(b), p_option_id: optionIds['쌀국수'], p_delta })
  assert.equal((await voteForSoup(1)).participation_count, 0)
  assert.equal((await voteForSoup(1)).participation_count, 1)
  await fails(call('cast_vote', { ...as(b), p_option_id: optionIds['돈까스'], p_delta: 1 }), 'VOTE_LIMIT')
  assert.equal((await voteForSoup(-1)).participation_count, 0)
  await call('cast_vote', { ...as(b), p_option_id: optionIds['돈까스'], p_delta: 1 })
  await fails(call('cast_vote', { ...as(host), p_option_id: optionIds['돈까스'], p_delta: -1 }), 'NO_VOTE_TO_REMOVE')
  state = await call('cast_vote', { ...as(host), p_option_id: optionIds['김치찌개'], p_delta: 1 })
  const votes = Object.fromEntries(state.options.map((o) => [o.name, o.votes]))
  assert.deepEqual(votes, { 김치찌개: 1, 돈까스: 1, 쌀국수: 1, 마라탕: 0 })
  assert.deepEqual(state.me?.votes, { [optionIds['김치찌개']]: 1 })
})

await step('룰렛: 방장만, 동시에 두 번 눌러도 결과는 하나', async () => {
  await fails(call('spin_wheel', as(host)), 'WRONG_PHASE')
  await call('advance_phase', { ...as(host), p_from: 'vote' })
  await fails(call('spin_wheel', as(b)), 'NOT_HOST')
  const [first, second] = await Promise.all([call('spin_wheel', as(host)), call('spin_wheel', as(host))])
  assert.ok(first.spin && second.spin)
  assert.deepEqual(first.spin, second.spin)
  assert.deepEqual(
    first.spin.segments.map((s) => [s.name, s.weight]),
    [
      ['김치찌개', 2],
      ['돈까스', 2],
      ['쌀국수', 2],
    ],
  )
  assert.ok(first.spin.winner_index >= 0 && first.spin.winner_index < 3)
  assert.ok(first.spin.offset >= 0.2 && first.spin.offset <= 0.8)
  const seenByB = await call('get_room', as(b))
  assert.deepEqual(seenByB.spin, first.spin)
  await fails(call('start_new_game', { ...as(host), p_spin_round: first.room.spin_round }), 'TOO_EARLY')
  state = first
})

await step('재도전: 애니메이션 중엔 불가, 선택을 바꿀 수 있고, 과반 동의 시 한 번만', async () => {
  const agree = (m: Member) => call('vote_respin', { ...as(m), p_agree: true })
  const decline = (m: Member) => call('vote_respin', { ...as(m), p_agree: false })
  await fails(agree(b), 'TOO_EARLY')
  const wait = state.spin!.started_at + 5100 - Date.now()
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)))
  // 3명 방: 동의 2명이면 재도전, "안 함" 2명이면 확정
  state = await decline(b)
  assert.deepEqual(state.respin, { agreed: 0, declined: 1, needed: 2, decline_needed: 2 })
  assert.equal(state.me?.respin_choice, 'decline')
  assert.equal(state.room.respin_closed, false)
  state = await agree(b)
  assert.deepEqual([state.respin.agreed, state.respin.declined], [1, 0], '선택을 바꾸면 표가 옮겨 감')
  assert.ok(state.spin, '과반 전에는 결과 유지')
  state = await agree(b)
  assert.equal(state.respin.agreed, 1, '같은 사람이 두 번 동의해도 1표')
  assert.equal((await call('get_room', as(c))).me?.respin_choice, null)
  state = await agree(c)
  assert.equal(state.spin, null)
  assert.equal(state.room.respin_used, true)
  assert.equal(state.room.spin_round, 2)
  state = await call('spin_wheel', as(host))
  assert.ok(state.spin)
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, state.spin!.started_at + 5100 - Date.now())))
  await fails(agree(b), 'RESPIN_USED')
  await fails(decline(b), 'RESPIN_USED')
})

await step('같은 방에서 새 게임: 방장만 시작하고 기존 참가자는 유지', async () => {
  const previous = state
  const restart = (member: Member) => call('start_new_game', { ...as(member), p_spin_round: previous.room.spin_round })
  await fails(restart(b), 'NOT_HOST')
  const [fresh, duplicate] = await Promise.all([restart(host), restart(host)])
  assert.equal(duplicate.room.version, fresh.room.version)
  assert.equal(fresh.room.version, previous.room.version + 1)
  assert.equal(fresh.room.code, host.code)
  assert.equal(fresh.room.host_id, host.participant_id)
  assert.deepEqual(fresh.participants, previous.participants)
  assert.equal(fresh.room.phase, 'propose')
  assert.equal(fresh.room.respin_used, false)
  assert.equal(fresh.room.respin_closed, false)
  assert.equal(fresh.spin, null)
  assert.deepEqual(fresh.options, [])
  assert.equal(fresh.participation_count, 0)
  const friend = await call('get_room', as(b))
  assert.deepEqual(friend.me, {
    id: b.participant_id,
    proposals: [],
    veto_option_id: null,
    veto_passed: false,
    votes: {},
    respin_choice: null,
  })
  const proposal = await call('propose_menu', { ...as(b), p_name: '새 메뉴' })
  assert.equal(proposal.participation_count, 1)
  assert.deepEqual((await restart(host)).options, proposal.options)
})

await step('재도전 안 함: 절반 이상이 고르면 결과 확정, 이후 투표 불가', async () => {
  // 4명 방: 동의 3명이면 재도전, "안 함" 2명이면 확정
  const h = await call<Member>('create_room', { p_nickname: '하나' })
  const members = [h]
  for (const nickname of ['둘', '셋', '넷']) members.push(await call<Member>('join_room', { p_code: h.code, p_nickname: nickname }))
  await call('advance_phase', { ...as(h), p_from: 'lobby' })
  await call('propose_menu', { ...as(h), p_name: '우동' })
  await call('propose_menu', { ...as(h), p_name: '카레' })
  for (const from of ['propose', 'veto', 'vote']) await call('advance_phase', { ...as(h), p_from: from })
  let s = await call('spin_wheel', as(h))
  const spun = s.spin
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, s.spin!.started_at + 5100 - Date.now())))
  s = await call('vote_respin', { ...as(members[1]), p_agree: true })
  s = await call('vote_respin', { ...as(members[2]), p_agree: false })
  assert.deepEqual(s.respin, { agreed: 1, declined: 1, needed: 3, decline_needed: 2 })
  assert.equal(s.room.respin_closed, false)
  s = await call('vote_respin', { ...as(members[3]), p_agree: false })
  assert.equal(s.room.respin_closed, true)
  assert.equal(s.room.respin_used, false)
  assert.deepEqual(s.spin, spun, '확정되면 결과는 그대로')
  await fails(call('vote_respin', { ...as(h), p_agree: true }), 'RESPIN_CLOSED')
  // 이전 버전 앱이 부르던 이름도 같은 규칙을 따름
  await fails(call('agree_respin', as(h)), 'RESPIN_CLOSED')
})

await step('당첨 확률이 칸 넓이(1 + 득표수)를 따름', async () => {
  // 같은 구성으로 600번 뽑아 분포를 확인합니다. 기대 비율 2:2:3
  const counts = [0, 0, 0]
  for (let i = 0; i < 600; i += 1) {
    const room = await call<Member>('create_room', { p_nickname: '방장' })
    await call('advance_phase', { ...as(room), p_from: 'lobby' })
    await call('propose_menu', { ...as(room), p_name: '가' })
    await call('propose_menu', { ...as(room), p_name: '나' })
    const friend = await call<Member>('join_room', { p_code: room.code, p_nickname: '친구' })
    const s = await call('propose_menu', { ...as(friend), p_name: '다' })
    await call('advance_phase', { ...as(room), p_from: 'propose' })
    await call('advance_phase', { ...as(room), p_from: 'veto' })
    const [ga, na, da] = s.options.map((o) => o.id)
    await call('cast_vote', { ...as(room), p_option_id: ga, p_delta: 1 })
    await call('cast_vote', { ...as(room), p_option_id: na, p_delta: 1 })
    await call('cast_vote', { ...as(friend), p_option_id: da, p_delta: 1 })
    await call('cast_vote', { ...as(friend), p_option_id: da, p_delta: 1 })
    await call('advance_phase', { ...as(room), p_from: 'vote' })
    const spun = await call('spin_wheel', as(room))
    counts[spun.spin!.winner_index] += 1
  }
  const share = counts.map((n) => n / 600)
  console.log(`      분포 ${counts.join(' / ')} (기대 약 171 / 171 / 257)`)
  assert.ok(Math.abs(share[0] - 2 / 7) < 0.08 && Math.abs(share[1] - 2 / 7) < 0.08 && Math.abs(share[2] - 3 / 7) < 0.08)
})

await db.close()
console.log(`\n${passed}개 통과`)
