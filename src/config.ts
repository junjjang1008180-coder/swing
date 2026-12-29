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
    airAccel: 10,
    airSpeedCap: 0.6,
    /** 착지 전후 각각의 버니합 판정 시간 */
    bhopWindow: 0.1,
    maxWalkableSlopeDeg: 45,
    maxSpeed: 60,
  },
  rope: {
    maxLength: 60,
    minLength: 4,
    reelSpeed: 12,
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
};
