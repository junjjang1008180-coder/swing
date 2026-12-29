/** 조절 가능한 모든 수치. 단위는 m, 초, 도. GAME_PLAN.md의 "시작 수치"가 기준이다. */
export const config = {
  physics: {
    /** 버니합 가속이 물리 간격에 따라 달라지므로 바꾸지 않는다. */
    hz: 120,
    /** 한 프레임에 따라잡을 최대 시간. 탭 전환 등으로 멈춘 뒤 물리가 몰리는 것을 막는다. */
    maxFrameTime: 0.1,
  },
  player: {
    capsuleRadius: 0.4,
    capsuleHeight: 1.8,
    /** 발바닥에서 눈까지의 높이 */
    eyeHeight: 1.65,
    runSpeed: 8,
    gravity: 25,
    jumpSpeed: 8.9,
    groundAccel: 10,
    friction: 6,
    /** 이보다 느리면 이 속도 기준으로 감속해 깔끔하게 멈춘다. */
    stopSpeed: 2,
    airAccel: 10,
    airSpeedCap: 0.6,
    /** 착지 전후 각각의 버니합 판정 시간 */
    bhopWindow: 0.1,
    maxWalkableSlopeDeg: 45,
    maxSpeed: 60,
    /** 벽과 바닥에서 띄워 두는 간격. 면에 끼는 것을 막는다. */
    skin: 0.01,
    /** 발밑에서 바닥을 찾는 거리 */
    groundProbe: 0.03,
    /** 달리는 속도에서는 경사가 꺾여도 이 높이까지 바닥에 붙는다. 더 빠르면 그대로 날아간다. */
    groundSnap: 0.3,
    groundSnapMaxSpeed: 9,
    /** 이보다 가파른 면에서 내려가는 쪽으로 입력하면 마찰 없이 가속한다. */
    downhillMinDeg: 5,
  },
  rope: {
    maxLength: 60,
    minLength: 4,
    reelSpeed: 12,
    /** 감는 속도가 붙는 빠르기(m/s²). 갑자기 튀지 않게 한다. */
    reelAccel: 60,
    /** 화면 중앙이 빗나갔을 때 손 쪽으로 더 찾는 각도 */
    assistDeg: 15,
    /** 조금 일찍 눌렀을 때 계속 걸 곳을 찾는 시간 */
    hookBuffer: 0.15,
  },
  view: {
    fovDeg: 90,
    near: 0.05,
    far: 1500,
    /** 마우스 1픽셀당 회전(라디안) */
    mouseSensitivity: 0.0022,
    maxPitchDeg: 89,
    maxPixelRatio: 2,
  },
  hud: {
    /** 버니합 증감 표시 시간 */
    bhopGainTime: 0.6,
    /** 이 속도(km/h)에서 숫자가 가장 붉어진다. */
    hotSpeedKmh: 120,
  },
  /** 일시정지 화면에서 바꾸는 설정의 기본값 */
  options: {
    autoJump: false,
    /** 켜면 낙하를 포함한 전체 속도를 표시한다. */
    showTotalSpeed: false,
  },
};
