import type { BoxShape, Scene } from './shapes';

const LENGTH = 200;
const WIDTH = 40;
const WALL = 0.5;

const box = (x: number, z: number, sx: number, sy: number, sz: number): BoxShape => ({
  base: { x, y: 0, z },
  size: { x: sx, y: sy, z: sz },
});

/** 길이 200m의 평평한 연습장. -Z 방향으로 달린다. */
export const flatPractice: Scene = {
  spawn: { x: 0, y: 0.05, z: LENGTH / 2 - 5 },
  floor: { width: WIDTH, length: LENGTH },
  shapes: [
    { base: { x: 0, y: -1, z: 0 }, size: { x: WIDTH, y: 1, z: LENGTH } },
    // 둘레 벽
    box(-(WIDTH + WALL) / 2, 0, WALL, 6, LENGTH),
    box((WIDTH + WALL) / 2, 0, WALL, 6, LENGTH),
    box(0, -(LENGTH + WALL) / 2, WIDTH + WALL * 2, 6, WALL),
    box(0, (LENGTH + WALL) / 2, WIDTH + WALL * 2, 6, WALL),
    // 벽 미끄러짐 연습용 벽과 기둥. 가운데 길은 비워 둔다.
    box(-12, 50, WALL, 4, 20),
    box(12, 50, WALL, 4, 20),
    box(-12, 0, 2, 4, 2),
    box(12, 0, 2, 4, 2),
    box(-12, -50, 6, 1, 6),
    box(12, -50, 6, 1, 6),
  ],
};
