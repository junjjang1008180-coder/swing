export type Quality = 'low' | 'normal' | 'high';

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
    runSpeed: 11,
    gravity: 18,
    jumpSpeed: 12.5,
    /** 공중에서 한 번 더 뛸 때의 위쪽 속도 */
    doubleJumpSpeed: 11,
    /** 작을수록 속도가 천천히 붙고, 방향을 바꿀 때 밀려난다. */
    groundAccel: 5,
    /** 작을수록 키를 놓은 뒤 멀리 미끄러진다. */
    friction: 3,
    /** 달리기보다 빠를 때 이동 키를 누르고 있으면 쓰는 마찰. 작을수록 속도가 오래 남는다. */
    fastFriction: 0.25,
    /** 달리기보다 빠를 때 이동 키를 놓고 있으면 쓰는 마찰. 뒤로 누르면 friction으로 멈춘다. */
    coastFriction: 1.2,
    /** 이보다 느리면 이 속도 기준으로 감속해 깔끔하게 멈춘다. */
    stopSpeed: 2,
    airAccel: 20,
    airSpeedCap: 1.8,
    /** 공중에서 이동 키 쪽으로 도는 힘(m/s²). 빠를수록 크게 돈다. */
    airTurn: 26,
    /** 느리게 떠 있을 때 달리기 속도까지 미는 힘(m/s²) */
    airPush: 14,
    /** 옆 키(앞 키와 함께 눌러도 된다)를 누르고 같은 쪽으로 이보다 빨리 시선을 돌리면(도/초) 버니합 가속으로 본다. */
    strafeYawRateDeg: 25,
    /**
     * 공기 저항. 속도의 제곱에 곱한다. 떨어질 때의 끝속도는 √(gravity / dragFall)이다.
     * 앞으로 날 때는 dragFromSpeed를 넘은 만큼만 받아, 버니합으로 얻은 속도를 지킨다.
     */
    dragForward: 0.002,
    dragFromSpeed: 20,
    dragFall: 0.0055,
    /** 이보다 세게 떨어지면(m/s) 발밑의 마찰로 수평 속도를 잃는다. 버니합으로 이으면 잃지 않는다. */
    hardLanding: 14,
    /** 넘친 충격 중 수평 속도에서 빠지는 비율 */
    landingGrip: 0.25,
    /** 아무리 세게 떨어져도 한 번에 잃는 수평 속도의 한도(비율) */
    landingMaxLoss: 0.1,
    /** 착지 전후 각각의 버니합 판정 시간 */
    bhopWindow: 0.15,
    /** 버니합에 성공할 때마다 더하는 수평 속도(m/s). hopMaxSpeed까지만 더한다. */
    hopGain: 1.5,
    hopMaxSpeed: 35,
    maxWalkableSlopeDeg: 45,
    maxSpeed: 60,
    /** 벽과 바닥에서 띄워 두는 간격. 면에 끼는 것을 막는다. */
    skin: 0.01,
    /** 발밑에서 바닥을 찾는 거리 */
    groundProbe: 0.03,
    /** 달리는 속도에서는 경사가 꺾여도 이 높이까지 바닥에 붙는다. 더 빠르면 그대로 날아간다. */
    groundSnap: 0.3,
    groundSnapMaxSpeed: 16,
    /** 이보다 가파른 면에서 내려가는 쪽으로 입력하면 마찰 없이 가속한다. */
    downhillMinDeg: 5,
    /** 내리막에서 가속하는 힘. 떨어지는 중력보다 크게 해 속도가 잘 붙게 한다. */
    downhillGravity: 32,
  },
  /** 서핑 경사와 벽면 경사를 타는 동안의 도움 */
  surf: {
    /** 면에 붙어 있을 때 아래로 미끄러지는 정도. 0이면 전혀 안 미끄러지고 1이면 도움이 없다. */
    slide: 0.02,
    /** 옆으로 미끄러지던 속도가 줄어드는 빠르기(1/초) */
    damping: 10,
    /** 줄어든 옆 속도 중 경사를 따라 앞으로 이어지는 비율 */
    keep: 0.9,
    /** 경사를 따라 가속하는 정도(m/s²)와 이 가속으로 낼 수 있는 최고 속도 */
    accel: 9,
    speed: 26,
    /** 타는 동안 면이 이 거리 안에 있어야 한다. */
    stickDistance: 0.15,
  },
  /** 벽 달리기와 벽 점프 */
  wall: {
    /** 벽을 따라가는 속도가 이보다 빨라야 달릴 수 있다. */
    minSpeed: 5,
    /** 벽을 달리는 동안의 중력 */
    gravity: 5,
    /** 벽에 붙는 순간 보장하는 위쪽 속도. 떨어지던 중에도 완만한 호를 그리며 달린다. */
    entryRise: 2.5,
    /** 떨어지다가 벽을 타기 시작할 때, 떨어지던 속도 중 벽을 따라 이어지는 비율 */
    keep: 0.9,
    /** 달리는 동안 벽이 이 거리 안에 있어야 한다. */
    stickDistance: 0.15,
    /** 한 벽에서 달릴 수 있는 시간 */
    maxTime: 1.6,
    /** 벽 점프로 벽에서 밀려나는 속도와 위로 뜨는 속도 */
    jumpOut: 7,
    jumpUp: 8.5,
    /** 벽에서 떨어진 뒤에도 벽 점프를 받아 주는 시간 */
    coyoteTime: 0.12,
    /** 벽을 찬 뒤 공중에서 방향을 틀지 않는 시간. 벽에서 멀어질 틈을 준다. */
    noSteerTime: 0.4,
    /** 누르는 쪽의 이 거리 안에 벽이나 가파른 경사면이 있으면 방향을 틀지 않는다. */
    noSteerDistance: 3,
  },
  /** 벽이나 옥상 모서리에 부딪혔을 때 속도를 남기는 정도 */
  impact: {
    /** 벽으로 이보다 빨리 파고들 때만 속도를 돌려준다(m/s). */
    wallMinSpeed: 4,
    /** 비스듬히 부딪혀 잃을 속도 중 벽을 따라 이어지는 비율 */
    wallKeep: 0.9,
    /** 정면으로 부딪힌 속도 중 벽을 타고 솟는 비율 */
    wallRise: 0.55,
    /** 아무리 세게 부딪혀도 이보다 빨리 솟지 않는다(m/s). */
    maxRise: 15,
    /** 한 번 솟은 뒤 다시 솟을 수 있을 때까지의 시간(초) */
    cooldown: 0.4,
    /** 건물의 위쪽 모서리와 옆 모서리를 이만큼 둥글게 깎인 것처럼 넘어간다(m). */
    topRadius: 1.2,
    sideRadius: 0.5,
    /** 이보다 빨리 모서리로 들어갈 때만 넘어간다(m/s). */
    cornerMinSpeed: 4,
    /** 모서리를 넘은 뒤 남는 수평 속도의 비율 */
    cornerKeep: 0.97,
    /** 모서리를 넘을 때 화면이 따라가는 빠르기(1/초) */
    cornerSmoothing: 12,
  },
  /** 1km 도시. 가운데 200m는 시험 구역이다. */
  city: {
    size: 1000,
    chunkSize: 100,
    seed: 20261229,
    /** 수집품을 얻는 거리 */
    pickupRadius: 2.2,
    /** 시작 위치. 여기서 가장 가까운 주택가 옥상에서 시작한다. */
    start: { x: -200, z: 260 },
    /** street는 청크 사이 큰길, alley는 필지 사이 골목의 너비. lots는 청크 한 변의 필지 수 */
    home: { street: 7, alley: 4.5, lots: 4, base: 34, hill: 3, uneven: 1 },
    office: { street: 22, alley: 17, lots: 2, base: 56, uneven: 10, mastHeight: 16 },
    site: { base: 35, craneHeight: 28 },
    tower: { street: 22, alley: 18, lots: 2, base: 62, peak: 185, uneven: 7, mastHeight: 16, ledge: 3 },
    /** 큰길 쪽 건물 벽에 붙이는 경사면. bottom은 아래쪽 모서리의 높이이고, 초고층만 그 자리의 평균 건물 높이에서 뺀다. */
    wallRail: {
      angleDeg: 60,
      /** 벽이 큰길 한가운데에서 이만큼 안에 있어야 붙인다. */
      reach: 13,
      home: { width: 1.8, bottom: 27 },
      office: { width: 3.5, bottom: 43 },
      site: { width: 1.8, bottom: 29 },
      tower: { width: 3.5, bottom: 30 },
    },
  },
  /** 기록 도전의 빛기둥 */
  challenge: {
    radius: 5,
    /** 옥상 바닥보다 이만큼 아래부터 위까지 닿은 것으로 본다. */
    below: 2,
    above: 16,
    /** 다시 도전할 때 시작점에서 이만큼 움직이면 시간이 간다. */
    moveToStart: 0.3,
  },
  /** 도로에 닿거나 구멍으로 떨어졌을 때 */
  fall: {
    /** 구멍 아래로 이만큼 떨어지면 하늘로 옮긴다(m). */
    depth: 40,
    /** 마지막 옥상보다 이만큼 위의 하늘에서 다시 떨어진다(m). */
    skyHeight: 40,
    /** 옥상 가장자리에서 이만큼 안쪽에 떨어진다. 다시 달려서 뛸 거리를 준다(m). */
    edgeMargin: 4,
  },
  /** 플레이어 주변 청크의 충돌체를 만들고 없애는 거리 */
  streaming: {
    /** 로프가 닿는 거리보다 이만큼 더 멀리서 미리 만든다. */
    margin: 40,
    /** 만드는 거리보다 이만큼 더 멀어져야 없앤다. 경계에서 반복해 만들지 않게 한다. */
    keep: 40,
    /** 이 안의 청크는 나눠 만들지 않고 바로 만든다. */
    immediate: 20,
  },
  rope: {
    maxLength: 60,
    minLength: 4,
    reelSpeed: 22,
    /** 감는 속도가 붙는 빠르기(m/s²). 갑자기 튀지 않게 한다. */
    reelAccel: 110,
    /** 느슨하던 로프가 팽팽해질 때, 조금 풀리며 버티는 힘(m/s²). 작을수록 더 늘어난다. */
    brake: 120,
    /** 아무리 세게 당겨져도 이보다 더 풀리지 않는다(m). 모자라면 더 세게 버틴다. */
    maxStretch: 1.5,
    /** 늘어난 로프가 원래 길이로 돌아오는 빠르기(1/초). 클수록 튕겨 오른다. */
    recoil: 3,
    /** 화면 중앙이 빗나갔을 때 손 쪽으로 더 찾는 각도 */
    assistDeg: 15,
    /** 조금 일찍 눌렀을 때 계속 걸 곳을 찾는 시간 */
    hookBuffer: 0.15,
  },
  view: {
    /** 빨라질 때 설정한 시야각에서 더 넓어지는 각도와, 가장 넓어지는 속도(m/s) */
    fastFovExtraDeg: 27,
    fastFovSpeed: 30,
    /** 1보다 작을수록 조금만 빨라져도 많이 넓어진다. */
    fastFovCurve: 0.8,
    /** 아무리 빨라도 이보다 넓어지지 않는다(도). 더 넓으면 화면 가장자리가 심하게 휜다. */
    maxFov: 120,
    /** 벽을 달릴 때 화면이 기우는 각도 */
    wallTiltDeg: 6,
    /** 시야각과 기울기가 따라가는 빠르기(1/초) */
    smoothing: 7,
    /** 안개가 끼기 시작하는 거리와 완전히 가리는 거리. 가려진 청크는 그리지 않는다. */
    fogNear: 110,
    fogFar: 480,
    near: 0.05,
    far: 1500,
    /** 마우스 1픽셀당 회전(라디안) */
    mouseSensitivity: 0.0022,
    maxPitchDeg: 89,
  },
  /**
   * 그래픽 품질. 보이는 거리와 물리는 모두 같아서 기록에 영향을 주지 않는다.
   * maxPixelRatio는 화면 점의 촘촘함, shadowMapSize는 그림자 그림의 크기(0이면 그림자 없음),
   * nearDistance는 건물 모델과 벽면 눈금을 그리는 거리(m)다. 더 멀면 창문 무늬를 넣은 상자로 바꾼다.
   */
  quality: {
    low: { maxPixelRatio: 1, shadowMapSize: 0, nearDistance: 90 },
    normal: { maxPixelRatio: 1.5, shadowMapSize: 2048, nearDistance: 160 },
    high: { maxPixelRatio: 2, shadowMapSize: 4096, nearDistance: 160 },
  },
  /** 해 질 녘의 하늘과 햇빛 */
  sky: {
    /** 해의 높이와 방향. 방향은 북쪽(-Z)에서 시계 방향으로 잰 각도다. */
    sunElevationDeg: 20,
    sunAzimuthDeg: 292,
    sunColor: 0xffb070,
    sunIntensity: 3.6,
    /** 그늘을 밝히는 하늘빛과 바닥빛 */
    ambientSky: 0xb9c3ea,
    ambientGround: 0x8a7468,
    ambientIntensity: 2.1,
    /** 하늘색: 꼭대기, 지평선, 해 쪽 지평선, 해 둘레의 빛 */
    top: 0x4f6390,
    horizon: 0xb3a0b4,
    /** 바닥의 구멍 너머로 보이는 깊은 곳의 색 */
    abyss: 0x10152a,
    sunHorizon: 0xf5b98a,
    glow: 0xffb060,
  },
  shadow: {
    /** 플레이어 둘레로 그림자를 그리는 거리(m) */
    range: 190,
    /** 해 쪽으로 그림자를 만드는 건물을 찾는 깊이 */
    depth: 900,
    /** 이만큼 움직일 때마다 그림자를 다시 그린다. */
    step: 20,
  },
  /** 화면 가장자리의 속도선. 속도는 m/s */
  speedLines: {
    fromSpeed: 12,
    fullSpeed: 28,
    opacity: 0.7,
    /** 선이 시작되는 자리(가운데 0, 화면 모서리 1). 빠를수록 slowReach에서 fastReach까지 안으로 들어온다. */
    slowReach: 0.5,
    fastReach: 0.3,
    /** 가장 빠를 때 선이 지나가는 빠르기가 몇 배 더해지는지 */
    rush: 2.5,
  },
  /** 센 착지의 화면 흔들림. 충격은 바닥에 부딪혀 잃은 속도(m/s)다. */
  shake: {
    /** 제자리 점프는 10, 5m 높이에서 떨어지면 13쯤이다. */
    fromImpact: 14,
    fullImpact: 32,
    maxDeg: 1.6,
    duration: 0.28,
    /** 흔들리는 동안 오가는 횟수 */
    wobbles: 2,
  },
  audio: {
    effectsGain: 1.1,
    reelGain: 0.22,
    /** 바람이 들리기 시작하는 속도, 가장 커지는 속도(m/s), 소리의 밝기(Hz) */
    wind: { gain: 0.65, fromSpeed: 8, fullSpeed: 38, lowCutoff: 260, highCutoff: 3800 },
    /** 이보다 약한 착지는 소리가 없고, 이 충격에서 가장 크다(m/s). */
    land: { quietImpact: 2, loudImpact: 30 },
  },
  thirdPerson: {
    /** 캐릭터 뒤로 물러나는 거리, 오른쪽 어깨 너머로 비키는 거리, 눈보다 높은 정도 */
    distance: 4.5,
    side: 0.7,
    height: 0.35,
    /** 카메라가 벽에 파묻히지 않게 하는 여유 */
    radius: 0.25,
    /** 벽에서 떨어진 뒤 원래 거리로 돌아가는 빠르기(1초에 늘어나는 비율) */
    returnSpeed: 2.5,
    /** 카메라가 이보다 가까우면 캐릭터를 숨긴다. */
    hideDistance: 1,
  },
  /** 로프 대신 보이는 레이저. 모양만 정하고 걸리는 시점이나 당기는 힘에는 영향을 주지 않는다. */
  laser: {
    /** 빔의 앞 끝이 날아가는 속도(m/s) */
    speed: 420,
    /** 빛이 번지는 폭과 꽂힌 자리의 빛 크기(m) */
    width: 0.16,
    flareSize: 0.45,
    /** 놓은 뒤 사라지는 시간과 꽂히는 순간 번쩍이는 시간(초) */
    fadeTime: 0.15,
    flashTime: 0.2,
    colors: { left: 0xffd23c, right: 0x39d4ff },
  },
  hud: {
    /** 버니합 증감 표시 시간 */
    bhopGainTime: 1,
    /** 속도계 숫자를 실제 km/h보다 몇 배로 크게 보여 줄지. 움직임에는 영향이 없다. */
    speedExaggeration: 2,
    /** 이 속도(m/s)에서 숫자가 가장 붉어진다. */
    hotSpeed: 33,
  },
  /** 일시정지 화면에서 바꾸는 설정의 기본값 */
  options: {
    autoJump: false,
    /** 켜면 낙하를 포함한 전체 속도를 표시한다. */
    showTotalSpeed: false,
    /** V 키로 바꾼다. */
    thirdPerson: false,
    /** 마우스 감도 배율 */
    sensitivity: 1,
    /** 시야각(도) */
    fov: 90,
    volume: 0.7,
    shake: true,
    speedLines: true,
    quality: 'high' as Quality,
  },
};

/** 숫자 설정의 범위. 메뉴의 슬라이더와 저장한 값을 확인하는 데 쓴다. */
export const optionRanges = {
  sensitivity: { min: 0.2, max: 3, step: 0.05 },
  fov: { min: 70, max: 110, step: 1 },
  volume: { min: 0, max: 1, step: 0.05 },
};

/** 여러 값 중 하나를 고르는 설정의 값과 이름 */
export const optionChoices = {
  quality: { low: '낮음', normal: '보통', high: '높음' } satisfies Record<Quality, string>,
};
