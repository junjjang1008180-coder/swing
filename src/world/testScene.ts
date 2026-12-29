import type { BoxShape } from './shapes';

/** 0단계 확인용 장면. 첫 상자는 윗면이 y=0인 바닥이다. */
export const testScene: readonly BoxShape[] = [
  { base: { x: 0, y: -1, z: 0 }, size: { x: 200, y: 1, z: 200 } },
  { base: { x: 0, y: 0, z: -12 }, size: { x: 4, y: 3, z: 4 } },
  { base: { x: -10, y: 0, z: -16 }, size: { x: 6, y: 8, z: 6 } },
  { base: { x: 11, y: 0, z: -20 }, size: { x: 8, y: 14, z: 8 } },
  { base: { x: 14, y: 0, z: 4 }, size: { x: 5, y: 5, z: 10 } },
  { base: { x: -12, y: 0, z: 10 }, size: { x: 7, y: 4, z: 5 } },
  { base: { x: 2, y: 0, z: 18 }, size: { x: 10, y: 10, z: 6 } },
];

export const testSpawn = { x: 0, y: 0, z: 0 };
