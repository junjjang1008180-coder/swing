# 로프 액션 오픈월드 게임

**작업 전에 반드시 `GAME_PLAN.md`를 읽는다.** 아래는 1부의 요약이며, 다르면 GAME_PLAN.md가 우선한다.

## 진행
- 요청받은 단계만 구현하고 멈춘다. 다음 단계 기능을 미리 만들지 않는다.
- 끝나면 `npm run typecheck`, `npm test`, `npm run build` 결과를 그대로 보고하고, 통과하면 단계 이름으로 커밋한다.
- 확인하지 못한 것은 확인했다고 쓰지 않는다. 조작감은 사용자가 판단한다.
- 설명은 한국어로 짧게 한다.

## 기술
- TypeScript, Vite, Three.js, Rapier(`@dimforge/rapier3d-compat`), Vitest. 목표는 M1 Pro 크롬 60fps.
- 플레이어 움직임은 직접 계산한다. Rapier는 충돌 검사(캡슐 스윕, 레이캐스트)에만 쓴다. 캐릭터 컨트롤러와 강체 이동 금지.
- 물리는 120Hz 고정, 화면은 두 상태 사이를 보간한다. 120Hz를 바꾸지 않는다.
- `src/physics/`는 Three.js와 화면 코드를 import하지 않는다.
- 조절 가능한 수치는 모두 `src/config.ts`에 둔다.

## 좌표와 충돌
- 1 = 1m, Y축이 위, 건물 원점은 바닥 한가운데.
- 충돌 모양과 보이는 모델을 분리한다. 충돌은 상자, 경사면, 단순 볼록 도형만. 모델이 없으면 같은 모양의 회색 도형을 표시한다.

## 입력
- Ctrl, Cmd는 쓰지 않는다. 오른쪽 클릭 메뉴를 막는다.
- 포커스나 포인터 잠금을 잃으면 눌린 키를 모두 해제하고 일시정지한다.

## 폴더
`src/` 아래 `input` 입력, `physics` 물리, `world` 배치 데이터, `render` 화면, `ui` 표시, `game` 게임 규칙, `audio` 소리. `assets/models/` 원본 GLB, `public/models/` 압축한 GLB(`npm run models`로 만든다), `tests/` 테스트.
