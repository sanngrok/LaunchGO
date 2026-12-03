-- 점심 룰렛 (LaunchGO) — Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 구조 요약
--   * 클라이언트는 테이블을 직접 읽거나 쓰지 않고, 아래 RPC 함수만 호출합니다.
--   * 모든 테이블은 RLS 가 켜져 있고, rooms 만 읽기(select)를 허용합니다.
--     Realtime 이 rooms.version 변화를 클라이언트에 알려 주기 위해서입니다.
--   * 누가 어떤 메뉴를 냈는지 / 누가 거부했는지 / 누가 몇 표 줬는지는 RPC 응답에
--     본인 것만 담기므로 다른 사람에게 보이지 않습니다.
--   * 로그인이 없으므로 참가자마다 비밀 토큰을 발급해 본인 확인에 씁니다.

-- ---------------------------------------------------------------------------
-- 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.rooms (
  code              text primary key,
  host_id           uuid,
  phase             text not null default 'lobby'
                    check (phase in ('lobby', 'propose', 'veto', 'vote', 'spin')),
  -- 방 안에서 무엇이든 바뀌면 1씩 올라갑니다. Realtime 은 이 값만 지켜봅니다.
  version           bigint not null default 1,
  -- 룰렛 결과. 한 번만 뽑아서 저장하고 모든 클라이언트가 이 값으로 재생합니다.
  spin_round        int not null default 1,
  spin_started_at   timestamptz,
  spin_winner_index int,
  spin_offset       double precision,   -- 당첨 칸 안에서 멈추는 위치 (0~1)
  spin_segments     jsonb,              -- 돌린 순간의 칸 구성 [{id,name,weight}]
  respin_used       boolean not null default false,
  -- 절반 이상이 "재도전 안 함"을 골라 결과가 확정됐는지
  respin_closed     boolean not null default false,
  created_at        timestamptz not null default now()
);

create table if not exists public.participants (
  id         uuid primary key default gen_random_uuid(),
  room_code  text not null references public.rooms (code) on delete cascade,
  nickname   text not null,
  joined_at  timestamptz not null default now(),
  unique (room_code, nickname)
);

create table if not exists public.participant_secrets (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  token          uuid not null default gen_random_uuid()
);

create table if not exists public.options (
  id         uuid primary key default gen_random_uuid(),
  room_code  text not null references public.rooms (code) on delete cascade,
  name       text not null,
  name_key   text not null,             -- 공백 제거 + 소문자. 같은 메뉴를 합치는 기준
  vetoed     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_code, name_key)
);

create table if not exists public.proposals (
  participant_id uuid not null references public.participants (id) on delete cascade,
  option_id      uuid not null references public.options (id) on delete cascade,
  room_code      text not null references public.rooms (code) on delete cascade,
  primary key (participant_id, option_id)
);

create table if not exists public.vetoes (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  option_id      uuid references public.options (id) on delete cascade, -- null: 이번엔 패스
  room_code      text not null references public.rooms (code) on delete cascade
);

create table if not exists public.votes (
  participant_id uuid not null references public.participants (id) on delete cascade,
  option_id      uuid not null references public.options (id) on delete cascade,
  room_code      text not null references public.rooms (code) on delete cascade,
  count          int not null check (count > 0),
  primary key (participant_id, option_id)
);

create table if not exists public.respin_votes (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  room_code      text not null references public.rooms (code) on delete cascade,
  agree          boolean not null default true   -- true: 재도전하자 / false: 재도전 안 함
);

-- 이미 만들어 둔 DB 에 나중에 추가된 열 (다시 실행해도 안전)
alter table public.vetoes alter column option_id drop not null;
alter table public.rooms add column if not exists respin_closed boolean not null default false;
alter table public.respin_votes add column if not exists agree boolean not null default true;

create index if not exists participants_room_idx on public.participants (room_code);
create index if not exists options_room_idx on public.options (room_code);
create index if not exists proposals_room_idx on public.proposals (room_code);
create index if not exists vetoes_room_idx on public.vetoes (room_code);
create index if not exists votes_room_idx on public.votes (room_code);
create index if not exists respin_votes_room_idx on public.respin_votes (room_code);

-- ---------------------------------------------------------------------------
-- RLS: 전부 잠그고 rooms 읽기만 허용
-- ---------------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.participant_secrets enable row level security;
alter table public.options enable row level security;
alter table public.proposals enable row level security;
alter table public.vetoes enable row level security;
alter table public.votes enable row level security;
alter table public.respin_votes enable row level security;

drop policy if exists "rooms are readable" on public.rooms;
create policy "rooms are readable" on public.rooms
  for select to anon, authenticated using (true);

grant select on public.rooms to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 내부 도우미 (클라이언트에서 직접 호출 불가)
-- ---------------------------------------------------------------------------

-- 본인 확인 + 방 행 잠금. 방을 바꾸는 모든 함수가 먼저 부릅니다.
-- 방 행을 잠그기 때문에 같은 방의 변경은 한 줄로 서서 차례로 처리됩니다.
create or replace function public._enter(p_code text, p_pid uuid, p_token uuid)
returns public.rooms
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms;
begin
  select * into r from rooms where code = p_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if not exists (
    select 1 from participants p
    join participant_secrets s on s.participant_id = p.id
    where p.id = p_pid and p.room_code = p_code and s.token = p_token
  ) then
    raise exception 'NOT_A_MEMBER';
  end if;
  return r;
end $$;

create or replace function public._bump(p_code text)
returns void
language sql security definer set search_path = public as $$
  update rooms set version = version + 1 where code = p_code;
$$;

create or replace function public._clean_nickname(p_nickname text)
returns text
language plpgsql immutable as $$
declare
  v text := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 1 or char_length(v) > 10 then
    raise exception 'BAD_NICKNAME';
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- 방 상태 조회 (모든 RPC 가 이 모양을 돌려줍니다)
-- ---------------------------------------------------------------------------

create or replace function public.get_room(p_code text, p_pid uuid default null, p_token uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.rooms;
  v_is_member boolean := false;
  v_participant_count int;
  v_me jsonb := null;
begin
  select * into r from rooms where code = p_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if p_pid is not null and p_token is not null then
    select exists (
      select 1 from participants p
      join participant_secrets s on s.participant_id = p.id
      where p.id = p_pid and p.room_code = p_code and s.token = p_token
    ) into v_is_member;
  end if;

  select count(*) into v_participant_count from participants where room_code = p_code;

  if v_is_member then
    v_me := jsonb_build_object(
      'id', p_pid,
      'proposals', coalesce((
        select jsonb_agg(option_id) from proposals where participant_id = p_pid
      ), '[]'::jsonb),
      'veto_option_id', (select option_id from vetoes where participant_id = p_pid),
      'veto_passed', exists (select 1 from vetoes where participant_id = p_pid and option_id is null),
      'votes', coalesce((
        select jsonb_object_agg(option_id, count) from votes where participant_id = p_pid
      ), '{}'::jsonb),
      -- 'agree' / 'decline' / null(아직 안 고름)
      'respin_choice', (select case when agree then 'agree' else 'decline' end from respin_votes where participant_id = p_pid)
    );
  end if;

  return jsonb_build_object(
    'server_now', floor(extract(epoch from clock_timestamp()) * 1000),
    'room', jsonb_build_object(
      'code', r.code,
      'phase', r.phase,
      'host_id', r.host_id,
      'version', r.version,
      'spin_round', r.spin_round,
      'respin_used', r.respin_used,
      'respin_closed', r.respin_closed
    ),
    'spin', case when r.spin_winner_index is null then null else jsonb_build_object(
      'round', r.spin_round,
      'started_at', floor(extract(epoch from r.spin_started_at) * 1000),
      'winner_index', r.spin_winner_index,
      'offset', r.spin_offset,
      'segments', r.spin_segments
    ) end,
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname) order by p.joined_at, p.id)
      from participants p where p.room_code = p_code
    ), '[]'::jsonb),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'name', o.name,
        'vetoed', o.vetoed,
        'votes', coalesce((select sum(v.count) from votes v where v.option_id = o.id), 0)
      ) order by o.created_at, o.id)
      from options o where o.room_code = p_code
    ), '[]'::jsonb),
    'participation_count', case r.phase
      when 'propose' then (select count(distinct participant_id) from proposals where room_code = p_code)
      when 'veto' then (select count(*) from vetoes where room_code = p_code)
      when 'vote' then (
        select count(*) from (
          select participant_id from votes where room_code = p_code
          group by participant_id having sum(count) >= 2
        ) completed
      )
      else null
    end,
    'respin', jsonb_build_object(
      'agreed', (select count(*) from respin_votes where room_code = p_code and agree),
      'declined', (select count(*) from respin_votes where room_code = p_code and not agree),
      -- 재도전에 필요한 수(과반): 참가자 수의 절반을 넘는 가장 작은 수
      'needed', v_participant_count / 2 + 1,
      -- 확정에 필요한 수(절반 이상): 이만큼 "안 함"이면 과반 동의가 불가능해집니다
      'decline_needed', (v_participant_count + 1) / 2
    ),
    'me', v_me
  );
end $$;

-- ---------------------------------------------------------------------------
-- 방 만들기 / 입장
-- ---------------------------------------------------------------------------

create or replace function public.create_room(p_nickname text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_nickname text := _clean_nickname(p_nickname);
  v_code text;
  v_pid uuid;
  v_token uuid;
  v_tries int := 0;
begin
  -- 하루 지난 방은 지워서 4자리 코드를 다시 쓸 수 있게 합니다.
  delete from rooms where created_at < now() - interval '24 hours';

  loop
    v_tries := v_tries + 1;
    v_code := lpad(floor(random() * 10000)::int::text, 4, '0');
    begin
      insert into rooms (code) values (v_code);
      exit;
    exception when unique_violation then
      if v_tries >= 200 then
        raise exception 'NO_FREE_CODE';
      end if;
    end;
  end loop;

  insert into participants (room_code, nickname) values (v_code, v_nickname) returning id into v_pid;
  insert into participant_secrets (participant_id) values (v_pid) returning token into v_token;
  update rooms set host_id = v_pid where code = v_code;

  return jsonb_build_object('code', v_code, 'participant_id', v_pid, 'token', v_token);
end $$;

create or replace function public.join_room(p_code text, p_nickname text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_nickname text := _clean_nickname(p_nickname);
  v_pid uuid;
  v_token uuid;
begin
  perform 1 from rooms where code = p_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if (select count(*) from participants where room_code = p_code) >= 20 then
    raise exception 'ROOM_FULL';
  end if;
  if exists (select 1 from participants where room_code = p_code and nickname = v_nickname) then
    raise exception 'NICKNAME_TAKEN';
  end if;

  insert into participants (room_code, nickname) values (p_code, v_nickname) returning id into v_pid;
  insert into participant_secrets (participant_id) values (v_pid) returning token into v_token;
  perform _bump(p_code);

  return jsonb_build_object('code', p_code, 'participant_id', v_pid, 'token', v_token);
end $$;

-- ---------------------------------------------------------------------------
-- 단계 전환 (방장만)
-- ---------------------------------------------------------------------------

create or replace function public.advance_phase(p_code text, p_pid uuid, p_token uuid, p_from text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
  v_next text;
begin
  if r.host_id is distinct from p_pid then
    raise exception 'NOT_HOST';
  end if;
  -- 두 번 눌렸거나 이미 넘어간 경우: 아무것도 하지 않고 현재 상태를 돌려줍니다.
  if r.phase <> p_from then
    return get_room(p_code, p_pid, p_token);
  end if;

  v_next := case r.phase
    when 'lobby' then 'propose'
    when 'propose' then 'veto'
    when 'veto' then 'vote'
    when 'vote' then 'spin'
    else null
  end;
  if v_next is null then
    raise exception 'NO_NEXT_PHASE';
  end if;
  if r.phase = 'propose' and (select count(*) from options where room_code = p_code) < 2 then
    raise exception 'NEED_MORE_OPTIONS';
  end if;

  update rooms set phase = v_next where code = p_code;
  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 메뉴 제안: 1인당 최대 2개, 같은 메뉴는 합칩니다
-- ---------------------------------------------------------------------------

create or replace function public.propose_menu(p_code text, p_pid uuid, p_token uuid, p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_key text;
  v_option_id uuid;
begin
  if r.phase <> 'propose' then
    raise exception 'WRONG_PHASE';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 12 then
    raise exception 'BAD_MENU_NAME';
  end if;
  if (select count(*) from proposals where participant_id = p_pid) >= 2 then
    raise exception 'PROPOSAL_LIMIT';
  end if;

  v_key := lower(regexp_replace(v_name, '\s+', '', 'g'));
  select id into v_option_id from options where room_code = p_code and name_key = v_key;
  if v_option_id is null then
    if (select count(*) from options where room_code = p_code) >= 24 then
      raise exception 'TOO_MANY_OPTIONS';
    end if;
    insert into options (room_code, name, name_key) values (p_code, v_name, v_key)
    returning id into v_option_id;
  end if;

  if exists (select 1 from proposals where participant_id = p_pid and option_id = v_option_id) then
    raise exception 'ALREADY_PROPOSED';
  end if;
  insert into proposals (participant_id, option_id, room_code) values (p_pid, v_option_id, p_code);

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 거부권: 후보 하나를 지우거나 패스합니다 (p_option_id = null).
-- ---------------------------------------------------------------------------

create or replace function public.cast_veto(p_code text, p_pid uuid, p_token uuid, p_option_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
  v_vetoed boolean;
begin
  if r.phase <> 'veto' then
    raise exception 'WRONG_PHASE';
  end if;
  if exists (select 1 from vetoes where participant_id = p_pid) then
    raise exception 'VETO_USED';
  end if;
  if p_option_id is not null then
    select vetoed into v_vetoed from options where id = p_option_id and room_code = p_code;
    if not found then
      raise exception 'OPTION_NOT_FOUND';
    end if;
    if v_vetoed then
      raise exception 'ALREADY_VETOED';
    end if;
    if (select count(*) from options where room_code = p_code and not vetoed) <= 1 then
      raise exception 'LAST_OPTION';
    end if;
    update options set vetoed = true where id = p_option_id;
  end if;

  insert into vetoes (participant_id, option_id, room_code) values (p_pid, p_option_id, p_code);

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 투표: 1인당 2표를 나눠 줍니다. p_delta 는 +1(주기) 또는 -1(거두기)
-- ---------------------------------------------------------------------------

create or replace function public.cast_vote(p_code text, p_pid uuid, p_token uuid, p_option_id uuid, p_delta int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
begin
  if r.phase <> 'vote' then
    raise exception 'WRONG_PHASE';
  end if;
  if p_delta not in (1, -1) then
    raise exception 'BAD_DELTA';
  end if;
  if not exists (select 1 from options where id = p_option_id and room_code = p_code and not vetoed) then
    raise exception 'OPTION_NOT_FOUND';
  end if;

  if p_delta = 1 then
    if coalesce((select sum(count) from votes where participant_id = p_pid), 0) >= 2 then
      raise exception 'VOTE_LIMIT';
    end if;
    insert into votes (participant_id, option_id, room_code, count) values (p_pid, p_option_id, p_code, 1)
    on conflict (participant_id, option_id) do update set count = votes.count + 1;
  else
    if not exists (select 1 from votes where participant_id = p_pid and option_id = p_option_id) then
      raise exception 'NO_VOTE_TO_REMOVE';
    end if;
    delete from votes where participant_id = p_pid and option_id = p_option_id and count <= 1;
    update votes set count = count - 1 where participant_id = p_pid and option_id = p_option_id;
  end if;

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 룰렛 돌리기 (방장만)
--   결과는 여기서 딱 한 번만 뽑습니다. 방 행을 잠근 채로 "이미 결과가 있는지"를
--   확인하므로, 방장이 동시에 두 번 눌러도 두 번째 호출은 첫 결과를 그대로 받습니다.
--   칸 넓이 = 기본 1 + 득표수.
-- ---------------------------------------------------------------------------

create or replace function public.spin_wheel(p_code text, p_pid uuid, p_token uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
  v_segments jsonb;
  v_total numeric;
  v_pick numeric;
  v_acc numeric := 0;
  v_index int := 0;
  v_winner int := null;
  v_seg jsonb;
begin
  if r.host_id is distinct from p_pid then
    raise exception 'NOT_HOST';
  end if;
  if r.phase <> 'spin' then
    raise exception 'WRONG_PHASE';
  end if;
  if r.spin_winner_index is not null then
    return get_room(p_code, p_pid, p_token);
  end if;

  select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'weight', s.weight) order by s.created_at, s.id)
  into v_segments
  from (
    select o.id, o.name, o.created_at,
           1 + coalesce((select sum(v.count) from votes v where v.option_id = o.id), 0) as weight
    from options o
    where o.room_code = p_code and not o.vetoed
  ) s;
  if v_segments is null then
    raise exception 'NO_OPTIONS';
  end if;

  select sum((e ->> 'weight')::numeric) into v_total from jsonb_array_elements(v_segments) e;
  v_pick := random() * v_total;
  for v_seg in select * from jsonb_array_elements(v_segments) loop
    v_acc := v_acc + (v_seg ->> 'weight')::numeric;
    if v_pick < v_acc then
      v_winner := v_index;
      exit;
    end if;
    v_index := v_index + 1;
  end loop;
  if v_winner is null then
    v_winner := jsonb_array_length(v_segments) - 1;
  end if;

  update rooms set
    spin_segments = v_segments,
    spin_winner_index = v_winner,
    spin_offset = 0.2 + random() * 0.6,
    -- 모든 화면이 같은 순간에 출발하도록 시작 시각을 조금 뒤로 잡습니다.
    spin_started_at = clock_timestamp() + interval '1500 milliseconds'
  where code = p_code;
  delete from respin_votes where room_code = p_code;

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 재도전 투표: "재도전하자"(p_agree = true) 또는 "재도전 안 함"(false) 중 하나를 고릅니다.
--   * 결론이 나기 전까지는 선택을 바꿀 수 있습니다.
--   * 과반이 동의하면 딱 한 번, 결과를 지우고 다시 돌릴 수 있게 됩니다.
--   * 절반 이상이 "안 함"이면 과반 동의가 불가능하므로 결과가 그대로 확정됩니다.
-- ---------------------------------------------------------------------------

create or replace function public.vote_respin(p_code text, p_pid uuid, p_token uuid, p_agree boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
  v_agreed int;
  v_declined int;
  v_total int;
begin
  if r.phase <> 'spin' or r.spin_winner_index is null then
    raise exception 'WRONG_PHASE';
  end if;
  if r.respin_used then
    raise exception 'RESPIN_USED';
  end if;
  if r.respin_closed then
    raise exception 'RESPIN_CLOSED';
  end if;
  if p_agree is null then
    raise exception 'BAD_CHOICE';
  end if;
  -- 애니메이션(약 5초)이 끝나기 전에는 받지 않습니다.
  if clock_timestamp() < r.spin_started_at + interval '5 seconds' then
    raise exception 'TOO_EARLY';
  end if;

  insert into respin_votes (participant_id, room_code, agree) values (p_pid, p_code, p_agree)
  on conflict (participant_id) do update set agree = excluded.agree;

  select count(*) filter (where agree), count(*) filter (where not agree)
  into v_agreed, v_declined
  from respin_votes where room_code = p_code;
  select count(*) into v_total from participants where room_code = p_code;

  if v_agreed * 2 > v_total then
    update rooms set
      respin_used = true,
      spin_round = spin_round + 1,
      spin_winner_index = null,
      spin_offset = null,
      spin_segments = null,
      spin_started_at = null
    where code = p_code;
    delete from respin_votes where room_code = p_code;
  elsif v_declined * 2 >= v_total then
    update rooms set respin_closed = true where code = p_code;
  end if;

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- 이전 버전 앱이 부르던 이름. 배포가 바뀌는 동안에도 동작하도록 남겨 둡니다.
create or replace function public.agree_respin(p_code text, p_pid uuid, p_token uuid)
returns jsonb
language sql security definer set search_path = public as $$
  select public.vote_respin(p_code, p_pid, p_token, true);
$$;

-- ---------------------------------------------------------------------------
-- 새 게임: 방장과 참가자를 유지하고 메뉴 제안부터 다시 시작합니다.
-- ---------------------------------------------------------------------------

create or replace function public.start_new_game(p_code text, p_pid uuid, p_token uuid, p_spin_round int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.rooms := _enter(p_code, p_pid, p_token);
begin
  if r.host_id is distinct from p_pid then
    raise exception 'NOT_HOST';
  end if;
  -- 이전 결과 화면에서 보낸 요청은 새 게임에 적용하지 않습니다.
  if r.spin_round is distinct from p_spin_round then
    return get_room(p_code, p_pid, p_token);
  end if;
  if r.phase <> 'spin' or r.spin_winner_index is null then
    raise exception 'WRONG_PHASE';
  end if;
  if clock_timestamp() < r.spin_started_at + interval '5 seconds' then
    raise exception 'TOO_EARLY';
  end if;

  delete from respin_votes where room_code = p_code;
  delete from vetoes where room_code = p_code;
  -- 제안과 득표는 options 외래 키의 cascade로 함께 지워집니다.
  delete from options where room_code = p_code;

  update rooms set
    phase = 'propose',
    spin_round = spin_round + 1,
    spin_started_at = null,
    spin_winner_index = null,
    spin_offset = null,
    spin_segments = null,
    respin_used = false,
    respin_closed = false
  where code = p_code;

  perform _bump(p_code);
  return get_room(p_code, p_pid, p_token);
end $$;

-- ---------------------------------------------------------------------------
-- 권한: 공개 RPC 만 anon 에게 열어 둡니다
-- ---------------------------------------------------------------------------

revoke all on function public._enter(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._bump(text) from public, anon, authenticated;
revoke all on function public._clean_nickname(text) from public, anon, authenticated;

grant execute on function public.get_room(text, uuid, uuid) to anon, authenticated;
grant execute on function public.create_room(text) to anon, authenticated;
grant execute on function public.join_room(text, text) to anon, authenticated;
grant execute on function public.advance_phase(text, uuid, uuid, text) to anon, authenticated;
grant execute on function public.propose_menu(text, uuid, uuid, text) to anon, authenticated;
grant execute on function public.cast_veto(text, uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.cast_vote(text, uuid, uuid, uuid, int) to anon, authenticated;
grant execute on function public.spin_wheel(text, uuid, uuid) to anon, authenticated;
grant execute on function public.vote_respin(text, uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.agree_respin(text, uuid, uuid) to anon, authenticated;
grant execute on function public.start_new_game(text, uuid, uuid, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: rooms 테이블의 변경을 구독할 수 있게 publication 에 추가
-- (대시보드 Database > Publications > supabase_realtime 에서 rooms 를 켜는 것과 같습니다)
-- ---------------------------------------------------------------------------

do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception
  when duplicate_object then null;
end $$;
