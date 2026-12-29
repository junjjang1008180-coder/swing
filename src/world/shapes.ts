import type { Challenge } from './challenges';
import type { District } from './districts';
import { addScaled, cross, dot, length, scale, vec3, type Vec3 } from '../physics/vec3';

/** 상자의 종류. 화면에서 모습을 정할 때 쓴다. block은 시험 구역의 크기가 제각각인 빌딩이다. */
export type BoxLook = 'home' | 'block' | 'office' | 'site' | 'tower' | 'podium' | 'mast' | 'hidden';

/** 충돌 모양이자, 모델이 없을 때 보이는 모양. base는 바닥 한가운데. */
export interface BoxShape {
  base: Vec3;
  size: Vec3;
  /** 닿으면 마지막 옥상 위 하늘에서 다시 나타나는 도로인지 */
  road?: boolean;
  look?: BoxLook;
}

export type RampKind = 'gentle' | 'surf' | 'launch' | 'wall';

/** 꼭짓점 수가 같은 두 단면을 이은 볼록 도형. 경사로 조각에 쓴다. */
export interface RampShape {
  ramp: RampKind;
  sections: readonly [readonly Vec3[], readonly Vec3[]];
}

export type Shape = BoxShape | RampShape;

export const isRamp = (shape: Shape): shape is RampShape => 'ramp' in shape;

/** 축에 나란한 상자 모양의 구역 */
export interface Zone {
  min: Vec3;
  max: Vec3;
}

export interface Course {
  start: Zone;
  finish: Zone;
}

/** 옥상 바닥에 그리는 길 안내 화살표 */
export interface Arrow {
  at: Vec3;
  yaw: number;
  route: 'safe' | 'fast';
}

/** 옥상 아래 숨은 빠른 길 */
export interface Shortcut {
  kind: 'dive' | 'surf';
  entrance: Vec3;
  exit: Vec3;
  shapes: readonly Shape[];
}

/** 건물 벽에 붙어 빠르게 탈 수 있는 경사면 한 줄 */
export interface WallRail {
  /** 경사면 폭의 한가운데, 아래쪽 모서리 높이 */
  start: Vec3;
  end: Vec3;
  /** 벽이 오른쪽에 오는 진행 방향 */
  forward: Vec3;
  shapes: readonly RampShape[];
}

/** 튜토리얼에서 배우는 기술 하나. 발판에 닿거나 횟수를 채우면 끝난다. */
export interface Lesson {
  id: string;
  text: string;
  reach?: BoxShape;
  count?: { of: 'bhops' | 'falls'; times: number };
  /** 갈고리를 걸 자리 */
  hook?: Vec3;
}

export interface Scene {
  spawn: Vec3;
  course?: Course;
  arrows?: readonly Arrow[];
  /** 원점을 중심으로 거리 눈금을 그릴 바닥의 크기. 도로에는 눈금이 이미 있다. */
  floor?: { width: number; length: number };
  shapes: readonly Shape[];
  /** 바닥에 뚫린 구멍. min과 max의 y는 바닥판의 아랫면과 윗면이다. */
  holes?: readonly Zone[];
  lessons?: readonly Lesson[];
  wallRails?: readonly WallRail[];
  districts?: readonly District[];
  /** 시작 옥상에서 이웃 구역으로 가는 길 안내 */
  routes?: readonly (readonly BoxShape[])[];
  shortcuts?: readonly Shortcut[];
  collectibles?: readonly Vec3[];
  challenges?: readonly Challenge[];
  /** 도전마다 밟을 수 있는 옥상의 순서. 길이 끊기지 않았는지 검사할 때 쓴다. */
  challengeRoutes?: ReadonlyMap<string, readonly BoxShape[]>;
}

export interface Face {
  points: Vec3[];
  /** 바깥쪽을 향하는 길이 1의 방향 */
  normal: Vec3;
}

export function centroid(points: readonly Vec3[]): Vec3 {
  const sum = points.reduce((total, p) => addScaled(total, p, 1), vec3(0, 0, 0));
  return scale(sum, 1 / points.length);
}

/** 경사로 조각의 면. points는 바깥에서 볼 때 반시계 방향이다. */
export function rampFaces({ sections: [a, b] }: RampShape): Face[] {
  const inside = centroid([...a, ...b]);
  const loops: Vec3[][] = [[...a], [...b]];
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    loops.push([a[i]!, a[j]!, b[j]!, b[i]!]);
  }

  const faces: Face[] = [];
  for (const points of loops) {
    // 뉴얼 방법: 높이가 0인 끝처럼 점이 겹친 면에서도 법선을 구할 수 있다.
    let area = vec3(0, 0, 0);
    for (let i = 0; i < points.length; i++) {
      area = addScaled(area, cross(points[i]!, points[(i + 1) % points.length]!), 1);
    }
    const size = length(area);
    if (size < 1e-6) continue;
    const normal = scale(area, 1 / size);
    const outward = dot(normal, addScaled(centroid(points), inside, -1)) > 0;
    faces.push(
      outward ? { points, normal } : { points: points.reverse(), normal: scale(normal, -1) },
    );
  }
  return faces;
}
