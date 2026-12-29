import { gentleRamp, launchRamp, surfRamp, wallCorner, wallRamp } from './ramps';
import type { BoxShape, Scene } from './shapes';

const WIDTH = 180;
const LENGTH = 220;
/** 서핑과 벽면 경사가 출발하는 단의 높이 */
const DECK = 16;
const DECK_FRONT = 34;
const TAN20 = Math.tan((20 * Math.PI) / 180);

const box = (
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): BoxShape => ({ base: { x, y, z }, size: { x: sx, y: sy, z: sz } });

const accessLength = DECK / TAN20;

/** 경사로 연습장. 시작 지점에서 -Z 방향으로 본다. */
export const rampPractice: Scene = {
  spawn: { x: 0, y: 0.05, z: 100 },
  floor: { width: WIDTH, length: LENGTH },
  shapes: [
    box(0, -1, 0, WIDTH, 1, LENGTH),
    box(-(WIDTH + 0.5) / 2, 0, 0, 0.5, 8, LENGTH),
    box((WIDTH + 0.5) / 2, 0, 0, 0.5, 8, LENGTH),
    box(0, 0, -(LENGTH + 0.5) / 2, WIDTH + 1, 8, 0.5),
    box(0, 0, (LENGTH + 0.5) / 2, WIDTH + 1, 8, 0.5),

    // 가운데: 출발 단으로 올라가는 완만한 경사
    ...gentleRamp({ at: { x: 0, y: 0, z: DECK_FRONT + 12 + accessLength } }, {
      length: accessLength,
      width: 10,
    }),
    box(0, 0, DECK_FRONT + 6, 66, DECK, 12),

    // 단 앞, 가운데 오른쪽: 서핑 경사 하나
    ...surfRamp({ at: { x: 6, y: 6, z: 32 } }, { length: 45, width: 12, fall: 5 }),

    // 단 앞, 맨 오른쪽: 서핑 경사 두 개를 이어 타는 구간
    ...surfRamp({ at: { x: 25, y: 8, z: 32 } }, { length: 40, width: 12, fall: 4 }),
    ...surfRamp({ at: { x: 25, y: 0, z: -13 } }, { length: 45, width: 14 }),

    // 단 앞, 왼쪽: 건물 벽에 기댄 경사를 타고 왼쪽 코너를 돈다
    ...wallRamp({ at: { x: -10, y: 2, z: 32 } }, { length: 24, width: 9 }),
    ...wallCorner({ at: { x: -10, y: 2, z: 8 } }, { width: 9, radius: 18 }),
    ...wallRamp({ at: { x: -28, y: 2, z: -10 }, yaw: Math.PI / 2 }, { length: 24, width: 9 }),
    box(-8.5, 0, 11, 3, 19, 42),
    box(-31, 0, -11.5, 42, 19, 3),

    // 오른쪽 끝: 올라갔다 내려오는 완만한 경사
    ...gentleRamp({ at: { x: 60, y: 0, z: 70 } }, { length: 30, width: 14 }),
    box(60, 0, 35, 14, 30 * TAN20, 10),
    ...gentleRamp({ at: { x: 60, y: 0, z: 0 }, yaw: Math.PI }, { length: 30, width: 14 }),

    // 왼쪽 끝: 점프대
    ...launchRamp({ at: { x: -68, y: 0, z: 60 } }, { length: 14, width: 10 }),
  ],
};
