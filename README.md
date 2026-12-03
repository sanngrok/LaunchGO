# 점심 룰렛 (LaunchGO)

친구들이 링크 하나로 같이 쓰는 실시간 점심 메뉴 룰렛입니다. 로그인 없이 닉네임만 넣고 들어와서, 메뉴 제안 → 거부권 → 투표 → 룰렛 순서로 오늘 점심을 정합니다.

- **바로 써 보기**: https://launch-go.vercel.app
- **스택**: Vite + React + TypeScript, UI는 [Astryx](https://github.com/meta/astryx), 실시간 동기화는 Supabase(Postgres + Realtime), 배포는 Vercel
- **화면**: 한국어, 폰 화면 우선

## 만든 이유

여럿이 점심 메뉴를 정할 때면 "아무거나"가 오가다 시간만 가고, 결국 목소리 큰 사람이 고른 메뉴로 가는 일이 많습니다. 이 앱은 그 과정을 짧고 공평하게 만들려고 만들었습니다.

- **모두의 의견이 들어갑니다.** 각자 메뉴를 내고, 누가 냈는지는 보이지 않아서 눈치 보지 않고 제안할 수 있습니다.
- **정말 싫은 메뉴는 피할 수 있습니다.** 한 사람당 거부권 한 장으로 후보 하나를 지웁니다.
- **인기 있는 메뉴가 유리하지만, 결과는 운에 맡깁니다.** 표를 많이 받은 메뉴일수록 룰렛 칸이 넓어집니다. 마지막은 룰렛이 정하니 결과에 대해 누구를 탓할 일이 없습니다.
- **준비할 것이 없습니다.** 설치도 로그인도 없이 링크만 열면 되고, 모두가 같은 화면을 실시간으로 봅니다.

## 진행 흐름

| 단계 | 하는 일 | 규칙 |
| --- | --- | --- |
| 1. 친구 모으기 | 방을 만들면 4자리 방 코드와 초대 링크(`/room/코드`)가 나옵니다 | 링크로 들어온 사람은 닉네임만 넣으면 참가 |
| 2. 메뉴 제안 | 먹고 싶은 메뉴를 넣습니다 | 1인 최대 2개. 같은 메뉴는 합쳐지고, 누가 넣었는지는 보이지 않음 |
| 3. 거부권 | "오늘은 절대 싫다" 한 장으로 후보 하나를 지웁니다 | 1인 1장, 되돌릴 수 없음. 마지막 남은 후보는 못 지움 |
| 4. 투표 | 남은 후보에 표를 나눠 줍니다 | 1인 2표. 칸 넓이 = 기본 1 + 득표수 |
| 5. 룰렛 | 방장이 돌리면 모든 화면에서 같은 애니메이션이 같은 순간에 돕니다 | 결과가 나오면 각자 "재도전하자" 또는 "재도전 안 함"을 고릅니다. 과반이 동의하면 딱 한 번 다시 돌리고, 절반 이상이 안 한다고 하면 그대로 확정 |

단계 전환과 돌리기는 방장만 합니다. 중간에 들어온 사람은 진행 중인 단계에 바로 합류합니다.

- 메뉴 제안, 거부권, 투표 단계에서 전체 참가자 중 몇 명이 참여했는지 실시간으로 보여 줍니다. 메뉴를 하나 이상 제안하면 참여로, 거부권을 쓰거나 **이번엔 패스**를 누르면 선택 완료로, 두 표를 모두 쓰면 투표 완료로 셉니다.
- 결과 화면에서 방장은 **같은 멤버로 새 게임**을 시작할 수 있습니다. 방 링크와 닉네임은 유지되고, 후보와 표, 거부권, 재도전 기록을 초기화한 뒤 메뉴 제안부터 시작합니다.

## 로컬에서 실행

```bash
npm install
npm run dev
```

`.env.local` 에 Supabase 키가 **없으면** 개발 서버가 내장 로컬 DB로 동작합니다. `supabase/schema.sql` 을 메모리 안의 Postgres(PGlite)에 그대로 올려서 쓰기 때문에, Supabase 프로젝트 없이도 전체 흐름을 돌려 볼 수 있습니다. 개발 서버를 끄면 방은 사라집니다.

여러 사람을 흉내 낼 때는 **시크릿 창이나 다른 브라우저**를 쓰세요. 참가자 정보를 `localStorage` 에 저장하기 때문에, 같은 브라우저의 탭 두 개는 같은 사람으로 인식됩니다(새로고침해도 같은 사람으로 복귀하기 위한 동작입니다).

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 (`dist/`) |
| `npm run test:sql` | `supabase/schema.sql` 의 게임 규칙을 로컬 Postgres에서 테스트 |
| `npm run theme:build` | `src/theme/lunchTheme.ts` 를 고친 뒤 테마 CSS/JS 다시 만들기 |
| `npm run lint` | 린트 |

## Supabase 설정

### 1. 프로젝트 만들기

[supabase.com](https://supabase.com) 에서 새 프로젝트를 만듭니다. 리전은 Seoul(`ap-northeast-2`)이 가장 빠릅니다.

### 2. 테이블과 함수 만들기

대시보드의 **SQL Editor** 에서 새 쿼리를 열고, [`supabase/schema.sql`](supabase/schema.sql) 내용을 통째로 붙여 넣어 실행합니다. 여러 번 실행해도 안전합니다.

이 한 번으로 만들어지는 것:

| 종류 | 이름 | 내용 |
| --- | --- | --- |
| 테이블 | `rooms` | 방 코드, 방장, 현재 단계, 룰렛 결과(당첨 인덱스·시작 시각·멈출 위치·칸 구성), 재도전 사용 여부 |
| 테이블 | `participants`, `participant_secrets` | 참가자와 본인 확인용 비밀 토큰 |
| 테이블 | `options`, `proposals` | 메뉴 후보와 "누가 제안했는지" |
| 테이블 | `vetoes`, `votes`, `respin_votes` | 거부권, 투표, 재도전 찬반 |
| 함수(RPC) | `create_room`, `join_room`, `get_room`, `advance_phase`, `propose_menu`, `cast_veto`, `cast_vote`, `spin_wheel`, `vote_respin`, `start_new_game` | 앱이 부르는 전부 |

보안 구조: 모든 테이블에 RLS가 켜져 있고 브라우저는 테이블을 직접 쓰지 못합니다. 읽기는 `rooms` 만 허용하고(Realtime 알림용), 나머지는 전부 위 함수로만 다룹니다. 그래서 "누가 어떤 메뉴를 냈는지 / 누가 지웠는지 / 누가 몇 표 줬는지"는 본인 것만 받아 볼 수 있습니다.

### 3. Realtime 켜기

`schema.sql` 마지막 줄이 `rooms` 테이블을 `supabase_realtime` publication 에 추가하므로 **따로 할 일은 없습니다.** 확인만 하려면:

- 대시보드 **Database → Publications → `supabase_realtime`** 에서 `rooms` 가 켜져 있는지 봅니다.
- 꺼져 있다면 거기서 켜거나, SQL Editor 에서 `alter publication supabase_realtime add table public.rooms;` 를 실행합니다.

동작 방식: 방 안에서 무엇이든 바뀌면 `rooms.version` 이 1 올라갑니다. 앱은 그 한 줄의 변경만 구독하다가, 알림이 오면 `get_room` 으로 방 전체 상태를 다시 읽습니다. 알림을 놓쳐도 4초마다 한 번씩 다시 읽기 때문에, Realtime 이 꺼져 있어도 느리게나마 동작합니다(화면 반영이 최대 4초 늦어짐).

### 4. 키 넣기

대시보드 **Project Settings → API** 에서 두 값을 복사해 `.env.local` 에 넣습니다(`.env.example` 을 복사해서 시작하세요).

```bash
cp .env.example .env.local
```

```
VITE_SUPABASE_URL=https://<프로젝트 ID>.supabase.co
VITE_SUPABASE_ANON_KEY=<Publishable key 또는 anon public key>
```

브라우저에 공개되는 키이므로 **service_role / secret 키는 넣지 마세요.** 값을 넣고 `npm run dev` 를 다시 시작하면 Supabase 로 동작합니다.

## Vercel 배포

1. 이 저장소를 GitHub 에 푸시합니다.
2. [vercel.com/new](https://vercel.com/new) 에서 저장소를 가져옵니다. Framework Preset 은 **Vite** 로 자동 인식됩니다(Build: `npm run build`, Output: `dist`).
3. **Environment Variables** 에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 를 넣고 배포합니다.

`/room/4827` 같은 주소로 바로 들어와도 열리도록 [`vercel.json`](vercel.json) 이 모든 경로를 `index.html` 로 돌려보냅니다. 환경 변수 없이 배포하면 앱이 설정 안내 화면을 띄웁니다.

## 룰렛 결과가 모든 화면에서 같은 이유

- 결과는 `spin_wheel` 함수가 **DB 안에서 한 번만** 뽑아 `rooms` 에 저장합니다: 당첨 칸 번호, 칸 안에서 멈출 위치, 회전 시작 시각, 그 순간의 칸 구성.
- 클라이언트는 뽑지 않습니다. 저장된 값과 서버 시각으로 "지금 몇 도 돌아가 있어야 하는지"만 계산해 그립니다. 그래서 도중에 들어오거나 새로고침해도 같은 각도에서 이어집니다.
- `spin_wheel` 은 방 행을 잠근 뒤 "이미 결과가 있는지"부터 확인합니다. 방장이 동시에 두 번 눌러도 두 번째 호출은 첫 결과를 그대로 돌려받습니다.
- 시작 시각은 호출 시점보다 1.5초 뒤로 잡아서, 알림이 조금 늦게 도착한 화면도 같은 순간에 출발합니다.

## 디자인과 Astryx

- 버튼, 입력, 카드, 다이얼로그, 토스트, 배지 등은 전부 Astryx 컴포넌트입니다. 직접 만든 UI는 룰렛 휠(SVG, [`src/components/RouletteWheel.tsx`](src/components/RouletteWheel.tsx)) 하나입니다.
- 테마는 내장 **Y2K** 테마를 `defineTheme({extends})` 로 확장한 [`src/theme/lunchTheme.ts`](src/theme/lunchTheme.ts) 입니다. 색, 둥근 정도, 4px 남색 외곽선, 눌리는 버튼이 여기 토큰과 컴포넌트 오버라이드로 들어 있습니다. 밝은 모드 하나로 고정입니다.
- `lunch.css` / `lunch.js` / `lunch.d.ts` 는 `npm run theme:build` 가 만든 파일입니다. 직접 고치지 말고 `lunchTheme.ts` 를 고친 뒤 다시 만드세요.
- 테마로 표현할 수 없는 것(배경 그라데이션, 화면 틀, 휠, 애니메이션)만 [`src/styles/app.css`](src/styles/app.css) 에 있고, 값은 테마 토큰(`var(--lunch-*)`)을 읽습니다.
- `prefers-reduced-motion` 이면 등장 애니메이션·전구 깜빡임·색종이를 끄고, 룰렛은 돌지 않고 결과 위치로 바로 갑니다.

## 폴더 구조

```
supabase/schema.sql        테이블, RLS, 게임 규칙(RPC), Realtime 설정
src/lib/backend.ts         서버와 이야기하는 유일한 창구 (Supabase / 로컬)
src/lib/wheel.ts           칸 넓이 규칙과 회전 계산 (순수 함수)
src/lib/identity.ts        참가자 id·토큰을 localStorage 에 저장
src/hooks/useRoom.ts       방 상태 동기화 (알림 + 주기적 재조회 + 시각 보정)
src/hooks/useSpinStage.ts  룰렛이 대기/회전/공개 중 어디인지
src/components/            룰렛 휠, 단계별 패널
src/pages/                 홈(방 만들기), 방
src/theme/                 Astryx 테마
dev/                       로컬 개발용 DB, SQL 테스트 (배포물에 포함되지 않음)
```

## 나중에 붙일 것들

이번 범위에서 뺀 기능과, 붙일 때 손댈 곳입니다.

| 기능 | 손댈 곳 |
| --- | --- |
| 최근 먹은 메뉴 페널티, 벌칙 칸 | 칸 넓이 계산 두 곳: `spin_wheel` (SQL, 실제 추첨)과 `segmentsFromOptions` (`src/lib/wheel.ts`, 화면 미리보기). 칸은 `{id, name, weight}` 목록이라 칸을 더하거나 가중치를 바꾸면 휠은 그대로 그립니다 |
| 예산·거리 필터 | `options` 테이블에 열을 추가하고 `get_room` 응답에 포함 |
| 계정/로그인 | `participants` 에 `user_id` 를 추가하고 `_enter` 의 본인 확인을 `auth.uid()` 로 교체 |
| 효과음 | `RouletteWheel` 에서 포인터가 칸 경계를 넘는 지점(`pointerTilt` 를 주는 곳)과 `burstConfetti` 호출 지점 |

## 알아 둘 점

- 방 코드는 숫자 4자리라 추측이 가능합니다. 친구끼리 쓰는 용도에 맞춘 선택이고, 민감한 내용은 담기지 않습니다.
- 방은 만든 지 24시간이 지나면 다음 방이 만들어질 때 지워집니다.
- 방장이 나가도 방장은 바뀌지 않습니다. 방장이 같은 기기로 다시 들어오면 이어서 진행할 수 있습니다.
- 재도전의 "과반"과 "절반 이상"은 그 방에 참가한 전체 인원 기준입니다(지금 접속해 있는지는 따지지 않음).
- `supabase/schema.sql` 을 고친 뒤에는 Supabase SQL Editor 에서 다시 실행해야 반영됩니다. GitHub 에 푸시해도 DB 는 바뀌지 않습니다.
