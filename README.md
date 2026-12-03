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
  render.js       Three.js 렌더러/조명 공용 설정
  quality.js      고품질 / 밸런스 모드
```

## 게임 추가

- 허브 게임: `games/<slug>/` 에 게임을 만들고 `games.json`에 항목을 추가합니다.
  ```json
  { "id": "my-game", "title": "내 게임", "description": "설명", "thumbnail": "games/my-game/thumb.png", "tags": ["3D"], "path": "games/my-game/index.html" }
  ```
- 외부 게임: 허브의 숨겨진 어드민 입구(푸터 "© Rift Hub" 5번 클릭 또는 Ctrl+Alt+A)로 등록합니다. 이 브라우저(localStorage)에만 저장됩니다.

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
- 서버가 안 되면 게임은 localStorage만으로 계속 동작해야 합니다.
- 서버 검증은 "그럴듯한지" 확인하는 수준입니다. 예: feed-animals는 총 수익 증가량이 (경과 시간 × 기지 수익률)을 넘으면 랭킹에서 제외합니다. 돈이 오가는 거래 등은 서버가 상태를 직접 계산하는 방식으로 따로 만들어야 합니다.
