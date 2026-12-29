import { vec3 } from '../physics/vec3';
import { createFloor } from './floor';
import { wallRamp } from './ramps';
import { topOf } from './roofs';
import type { BoxShape, Lesson, Scene, Shape } from './shapes';

/** z0에서 z1까지(-Z 방향)의 발판. top은 윗면 높이 */
const platform = (z0: number, z1: number, top: number, x = 0, width = 16): BoxShape => ({
  base: vec3(x, 0, (z0 + z1) / 2),
  size: vec3(width, top, z0 - z1),
});
const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, look?: 'mast'): BoxShape => ({
  base: vec3(x, y, z),
  size: vec3(sx, sy, sz),
  ...(look && { look }),
});

const start = platform(232, 206, 30);
const jump = platform(200, 180, 30);
// 한 번 뛰어서는 닿지 않는 높이
const double = platform(175, 151, 36.5);
const bhop = platform(146, 64, 33);
// 벽을 달려야 건너는 간격
const wall = block(5, 24, 47, 2, 24, 40);
const afterWall = platform(34, 8, 31, -5, 30);
const crane = block(0, 58, -14, 20, 3, 3, 'mast');
const afterRope = platform(-32, -54, 23, 0, 30);
const tower = platform(-64, -84, 44);
const pole = block(0, 44, -74, 2.5, 26, 2.5, 'mast');
const railWall = block(18, 0, -130, 20, 47, 80);
const last = platform(-174, -210, 26, 4, 24);

const platforms = [start, jump, double, bhop, afterWall, afterRope, tower, last];

const lessons: readonly Lesson[] = [
  { id: 'run', text: 'WASD로 움직이고 마우스로 둘러보세요. 앞 발판 끝까지 달려 Space로 뛰어넘으세요', reach: jump },
  { id: 'double', text: '공중에서 Space를 한 번 더 누르면 더블점프입니다. 높은 발판에 올라가세요', reach: double },
  { id: 'land', text: '키를 놓아도 관성으로 미끄러집니다. 다음 긴 발판으로 내려가세요', reach: bhop },
  { id: 'bhop', text: '버니합: 착지하는 순간 Space를 다시 눌러 속도를 이어 가세요', count: { of: 'bhops', times: 3 } },
  { id: 'wall', text: '오른쪽 벽에 비스듬히 뛰어 W를 누르면 벽을 달립니다. 벽에서 Space로 차고 나가세요', reach: afterWall },
  {
    id: 'rope',
    text: '뛰면서 노란 크레인을 보고 마우스 왼쪽(Q)을 누르고 있으면 갈고리가 걸립니다. 앞으로 흔들릴 때 놓고 더블점프로 건너세요',
    reach: afterRope,
    hook: vec3(0, 59, -12.6),
  },
  {
    id: 'reel',
    text: '탑 꼭대기에 갈고리를 걸고 Shift를 누르고 있으면 감으며 올라갑니다',
    reach: tower,
    hook: vec3(0, 68, -72.8),
  },
  { id: 'rail', text: '오른쪽 건물 벽의 경사면에 내려앉아 W로 가속하고, 끝에서 Space로 뛰세요', reach: last },
  { id: 'fall', text: '마지막! 바닥의 구멍으로 떨어져 보세요. 하늘에서 다시 나타납니다', count: { of: 'falls', times: 1 } },
];

const buildings: readonly Shape[] = [
  ...platforms,
  wall,
  crane,
  pole,
  railWall,
  ...wallRamp({ at: vec3(8, 32, -90) }, { length: 80, width: 4 }),
];
const { roads, holes } = createFloor(600, buildings);

/** 기술을 하나씩 배우며 -Z 방향으로 나아가는 튜토리얼 코스 */
export const tutorialScene: Scene = {
  spawn: vec3(0, 30.05, 228),
  lessons,
  arrows: platforms.slice(0, -1).map((shape) => ({
    at: vec3(shape.base.x, topOf(shape), shape.base.z - shape.size.z / 2 + 4),
    yaw: 0,
    route: 'safe',
  })),
  holes,
  shapes: [...roads, ...buildings],
};
