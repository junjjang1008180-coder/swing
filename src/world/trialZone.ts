import type { Vec3 } from '../physics/vec3';
import { createFloor } from './floor';
import { gentleRamp, launchRamp, surfRamp } from './ramps';
import type { Arrow, BoxShape, Scene, Shape } from './shapes';

/** 둘레의 빌딩과 어울리게 시험 구역 전체를 들어 올린 높이(m). 아래의 높이는 모두 이 위에서 잰다. */
export const TRIAL_LIFT = 24;

/** x, z 범위와 옥상 높이로 건물을 만든다. */
const roof = (x0: number, x1: number, z0: number, z1: number, height: number): BoxShape => ({
  base: { x: (x0 + x1) / 2, y: 0, z: (z0 + z1) / 2 },
  size: { x: x1 - x0, y: height + TRIAL_LIFT, z: z1 - z0 },
  look: 'block',
});

const tower = (x: number, z: number, size: number, height: number): BoxShape =>
  roof(x - size / 2, x + size / 2, z - size / 2, z + size / 2, height);

const NORTH = 0;
const EAST = -Math.PI / 2;
const NORTH_EAST = -Math.PI / 4;
const at = (x: number, y: number, z: number): Vec3 => ({ x, y: y + TRIAL_LIFT, z });
const sized = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const safe = (x: number, y: number, z: number, yaw: number): Arrow => ({ at: at(x, y, z), yaw, route: 'safe' });
const fast = (x: number, y: number, z: number, yaw: number): Arrow => ({ at: at(x, y, z), yaw, route: 'fast' });

const SLOPE_DROP = 8;
const SLOPE_LENGTH = SLOPE_DROP / Math.tan((20 * Math.PI) / 180);

const buildings: readonly Shape[] = [
  // 출발 옥상
  roof(-84, -58, 74, 100, 20),

  // 안전한 길 1: 짧은 간격의 옥상 (버니합)
  roof(-84, -66, 50, 70, 19),
  roof(-84, -66, 25, 45.5, 18),
  // 안전한 길 2: 내리막에서 가속해 점프대로 뛴다 (경사로)
  roof(-84, -66, -17, 25, 10),
  ...gentleRamp(
    { at: at(-75, 10, 25 - SLOPE_LENGTH), yaw: Math.PI },
    { length: SLOPE_LENGTH, width: 18 },
  ),
  ...launchRamp({ at: at(-75, 10, -7) }, { length: 10, width: 10, angleDeg: 25 }),
  roof(-84, -60, -92, -24, 8),
  // 안전한 길 3: 크레인 팔에 로프를 걸고 큰길을 건넌다 (로프)
  { base: at(-40, 36, -83), size: sized(4, 3, 30), look: 'mast' },
  { ...roof(-43, -37, -100, -94, 36), look: 'mast' },
  roof(-30, 10, -92, -70, 2.5),
  // 같은 큰길을 로프 없이 건너는 방법: 남쪽 광고판 벽을 달린 뒤 벽을 차고 뛴다 (벽)
  { base: at(-41, 2, -69.25), size: sized(34, 17, 1.5) },
  // 안전한 길 4: 도착점까지 버니합
  roof(14.5, 32, -92, -70, 3.5),
  roof(36.5, 54.5, -92, -70, 4.5),

  // 빠른 길: 서핑 경사 -> 높은 빌딩 사이 로프 -> 옥상 하나를 딛고 도착
  ...surfRamp({ at: at(-60, 8, 76), yaw: NORTH_EAST }, { length: 53, width: 12, fall: 7 }),
  tower(-18, 6, 18, 45),
  tower(34, 10, 18, 55),
  tower(31, -43, 18, 45),
  tower(62, -44, 20, 14),

  // 도착 옥상
  roof(60, 96, -100, -66, 5.5),

  // 그 밖의 건물. 로프를 걸어 다른 길을 찾을 수 있다.
  tower(-40, -20, 18, 32),
  tower(0, 72, 20, 38),
  tower(62, 62, 24, 42),
  tower(80, 0, 18, 36),
  tower(-8, -40, 16, 26),
];

const { roads, holes } = createFloor(200, buildings);

/**
 * 200m x 200m 시험 구역. -Z가 북쪽(지도 위쪽), +X가 동쪽이다.
 * 남서쪽 옥상에서 출발해 북동쪽 옥상에 도착한다.
 */
export const trialZone: Scene = {
  spawn: at(-71, 20.05, 95),
  course: {
    start: { min: at(-84, 19, 86), max: at(-58, 26, 100) },
    finish: { min: at(66, 5.5, -98), max: at(92, 18, -72) },
  },
  arrows: [
    safe(-75, 20, 80, NORTH),
    safe(-75, 19, 60, NORTH),
    safe(-75, 18, 35, NORTH),
    safe(-75, 10, -2, NORTH),
    safe(-72, 8, -50, NORTH),
    safe(-66, 8, -81, EAST),
    safe(-10, 2.5, -81, EAST),
    safe(23, 3.5, -81, EAST),
    safe(45, 4.5, -81, EAST),
    fast(-64, 8, -73, EAST),
    fast(-62, 20, 78, NORTH_EAST),
    fast(62, 14, -44, NORTH),
  ],
  shapes: [...roads, ...buildings],
  holes,
};
