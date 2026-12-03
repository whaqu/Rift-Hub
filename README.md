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
