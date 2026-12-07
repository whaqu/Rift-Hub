# Rift Hub

게임 허브. 이 레포에서 만든 게임과, 직접 만든 웹게임 링크를 한 곳에서 실행합니다.

## 구조

```
index.html        허브 페이지
hub/              허브 UI (style.css, app.js)
Image/            게임 썸네일 등 이미지 보관 폴더
games.json        허브 게임 목록 (비어 있음)
shared/           모든 허브 게임이 공유하는 모듈
  gate.js         허브를 거치지 않은 직접 접속 차단
  input.js        터치/키보드 입력 모드 감지 (data-input 속성, rift:input-mode 이벤트)
  supabase.js     공유 Supabase 연결 (Rift-Hub 프로젝트, publishable key만 사용)
  guard.js        개발자 도구 차단 (소프트 억제)
  guard-boot.js   허브·모든 게임 <head>에서 guard.js를 켜는 부트스트랩 (localhost에서는 꺼짐, ?guard=1로 강제)
  arcade.js/css   2D 캔버스 게임 공용 틀 (타이틀·일시정지·게임오버·최고점수·입력 모드·음소거)
  fx.js           효과음(WebAudio 합성, 파일 없음) + 파티클/떠오르는 글자/링 + 화면 흔들림 (api.fx / api.sfx)
  render.js       Three.js 렌더러/조명 공용 설정
  quality.js      고품질 / 밸런스 모드
```

## 게임 추가

- 허브 게임: `games/<slug>/` 에 게임을 만들고 `games.json`에 항목을 추가합니다.
  ```json
  { "id": "my-game", "title": "내 게임", "description": "설명", "thumbnail": "games/my-game/thumb.png", "tags": ["3D"], "path": "games/my-game/index.html" }
  ```
- 외부 게임: 허브의 숨겨진 어드민 입구(푸터 "© Rift Hub" 5번 클릭 또는 Ctrl+Alt+A)로 등록합니다. 이 브라우저(localStorage)에만 저장됩니다.

## 개발자 콘솔 차단

새 페이지(허브/게임)를 만들 때 `<head>`에 `<script type="module" src="(경로)/shared/guard-boot.js"></script>`를 꼭 넣습니다. F12·Ctrl+Shift+I/J/C·Ctrl+U·우클릭 차단, console 무력화, 개발자 도구가 열리면 화면 가림.

## 실행

정적 사이트입니다. 로컬에서는 아무 정적 서버로 열면 됩니다.

```
npx serve .
```

## 참고

- `shared/render.js`, `shared/quality.js`는 아직 실행 검증되지 않았습니다.
- `shared/guard.js`, `shared/gate.js`는 클라이언트 측 억제이며 우회할 수 있습니다. 중요한 데이터는 서버(Supabase)에서 검증합니다.

## 게임 서버(Supabase) 규칙

모든 게임은 같은 Supabase 프로젝트(Rift-Hub)를 쓰고, **이름 접두사로 구분**합니다. (public 스키마)

| 접두사 | 용도 | 예 |
| --- | --- | --- |
| `hub_*` | 허브 공용 | `hub_games`, `hub_admins`, `hub_devices` |
| `<slug>_*` | 게임 전용 (slug의 `-`는 `_`) | `feed_animals_players`, `feed_animals_sync()` |

- 새 게임을 추가하면 마이그레이션(`supabase/migrations/날짜_<slug>.sql`)에 테이블·함수를 모두 같은 접두사로 만듭니다.
- 모든 테이블은 RLS를 켜고 정책을 두지 않습니다. 클라이언트는 테이블에 직접 접근하지 않고 `security definer` RPC만 호출합니다. (`shared/supabase.js`의 `rpc()`)
- 본인 확인은 로그인 대신 **기기 토큰**을 씁니다. 토큰은 브라우저 localStorage(`rift:device-token`)에만 있고, 서버에는 SHA-256 해시만 저장됩니다(`hub_devices`). 모든 게임이 공유합니다.

### 계정 (닉네임 + 비밀번호, 이메일 없음)

- 허브 상단 "로그인"에서 가입/로그인합니다. 서버는 `hub_accounts`(bcrypt 해시) / `hub_sessions`(토큰 해시)에 저장하고 RPC(`hub_register`, `hub_login`, `hub_me`, `hub_logout`, `hub_change_password`)로만 접근합니다. 마이그레이션: `supabase/migrations/20261204_hub_accounts.sql`
- 계정마다 `hub_devices` 행이 하나 있고, 로그인 토큰은 그 행(`device_id`)으로 풀립니다. 게임 RPC는 기존처럼 `p_token`만 받으면 되고, 어느 기기에서든 같은 진행을 이어갑니다.
- 게임에서 쓰는 법: `import { getAuthToken, getNickname } from '../../shared/auth.js'` — 서버 호출에는 `getAuthToken()`(로그인 안 했으면 손님 기기 토큰), 표시 이름은 `getNickname()`(로그인 안 했으면 `null`).
- 같은 닉네임으로 가입하면 그 닉네임으로 진행 중이던 손님 기록을 이어받습니다(`hub_claimable_device`). **새 게임이 닉네임을 따로 저장하면 `hub_nickname_taken` / `hub_claimable_device`에 그 게임 테이블을 추가**하세요.
- 로컬 저장은 계정별로 섞이지 않게 `owner`(계정 닉네임)를 함께 저장합니다.
- 비밀번호는 이메일이 없어 복구할 수 없습니다. 5번 틀리면 2분간 잠깁니다.

- 서버가 안 되면 게임은 localStorage만으로 계속 동작해야 합니다.
- 서버 검증은 "그럴듯한지" 확인하는 수준입니다. 예: feed-animals는 총 수익 증가량이 (경과 시간 × 기지 수익률)을 넘으면 랭킹에서 제외합니다. 돈이 오가는 거래 등은 서버가 상태를 직접 계산하는 방식으로 따로 만들어야 합니다.

## 단일 접속 / 리프트 토큰 (2026-12-07)

- **계정당 동시 접속 1개**: 같은 계정으로 다른 기기에서 로그인하면 먼저 접속해 있던 기기는 내보내집니다. 서버(`hub_make_session`)가 새 로그인 때 기존 세션을 무효로 만들고, `shared/session-watch.js`(guard-boot가 자동으로 불러옴)가 15초마다 `hub_me`로 확인해 게임은 안내 후 3초 뒤 허브로, 허브는 안내창만 띄웁니다.
- **리프트 토큰**: 허브 상단 코인 버튼 → 퀘스트 목록. 현재 퀘스트: 무한의 계단 500층 / 먹이 게임 힘 300레벨 / 스택 타워 50층 / 먹자골목 런 5,000점 (각 1개).
  - 퀘스트 수치는 서버 `hub_quests`(마이그레이션 `20261207_single_session_rift_tokens.sql`)와 클라이언트 `shared/quests.js`에 같은 값으로 두고, `tests/quests.test.mjs`가 일치 여부를 검사합니다.
  - 판정은 서버: `hub_run_start`(판 시작 시각 기록) → `hub_quest_claim`(점수·최소 소요 시간 확인, 기기당 퀘스트별 1번). 힘 레벨은 서버에 저장된 플레이어 기록으로 판정. 토큰은 로그인한 계정에만 쌓이고 장부 `hub_token_ledger`(사용 시 delta<0 행 추가)에 기록.
  - 새 퀘스트 추가: ① `shared/quests.js` ② 서버 마이그레이션의 `hub_quests` insert ③ 게임에서 `createRunTracker(id)`의 `begin()`/`report(점수)` 호출.
- **테스트**: `node --test tests/*.test.mjs` (클라이언트), `supabase/tests/*.test.sql` (서버 시나리오 — 마이그레이션 뒤에 실행, 끝에서 일부러 예외를 던져 롤백, `ALL_PASSED`가 나오면 통과).
