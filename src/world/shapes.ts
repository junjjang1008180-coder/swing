import { addScaled, cross, dot, length, scale, vec3, type Vec3 } from '../physics/vec3';

/** 충돌 모양이자, 모델이 없을 때 보이는 모양. base는 바닥 한가운데. */
export interface BoxShape {
  base: Vec3;
  size: Vec3;
  /** 닿으면 마지막 옥상에서 부활하는 도로인지 */
  road?: boolean;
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

export interface Scene {
  spawn: Vec3;
  course?: Course;
  arrows?: readonly Arrow[];
  /** 원점을 중심으로 거리 눈금을 그릴 바닥의 크기. 도로에는 눈금이 이미 있다. */
  floor?: { width: number; length: number };
  shapes: readonly Shape[];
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
