import type { BoxShape, Scene } from './shapes';

const building = (x: number, z: number, height: number, width = 20, depth = 20): BoxShape => ({
  base: { x, y: 0, z },
  size: { x: width, y: height, z: depth },
});

/** 로프 연습장. 높이 30~60m 건물 10개가 폭 24m 길 양쪽에 엇갈려 있다. */
export const ropePractice: Scene = {
  spawn: { x: 0, y: 30.05, z: 98 },
  // 빠르게 날아가도 바닥 밖으로 떨어지지 않게 넓게 둔다.
  floor: { width: 800, length: 800 },
  shapes: [
    { base: { x: 0, y: -1, z: 0 }, size: { x: 800, y: 1, z: 800 } },
    building(0, 98, 30),
    building(-22, 60, 45),
    building(22, 40, 50),
    building(-22, 20, 55),
    building(22, 0, 42),
    building(-22, -20, 48),
    building(22, -40, 60),
    building(-22, -60, 52),
    building(22, -80, 45),
    building(0, -125, 36, 40, 20),
  ],
};
