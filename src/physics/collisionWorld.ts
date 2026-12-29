import RAPIER from '@dimforge/rapier3d-compat';
import {
  centroid,
  isRamp,
  rampFaces,
  type BoxShape,
  type Face,
  type RampShape,
  type Shape,
} from '../world/shapes';
import type { SurfaceHit, SurfaceRaycaster } from './hookAim';
import { addScaled, dot, length, scale, vec3, type Vec3 } from './vec3';

const NO_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/** Rapier는 32비트라서 도형이 200m를 넘으면 스윕이 빗나간다. 큰 상자는 이 크기 이하로 나눈다. */
const MAX_COLLIDER_SIZE = 25;

interface Span {
  center: number;
  half: number;
  /** 이 축의 -1 또는 +1 쪽이 이웃 조각과 맞닿아 있는지 */
  isHidden: (side: number) => boolean;
}

function splitSpan(center: number, size: number): Span[] {
  const count = Math.ceil(size / MAX_COLLIDER_SIZE);
  const part = size / count;
  return Array.from({ length: count }, (_, i) => ({
    center: center - size / 2 + part * (i + 0.5),
    half: part / 2,
    isHidden: (side) => (side < 0 && i > 0) || (side > 0 && i < count - 1),
  }));
}

/** 이 각도 안에서 실제 면과 나란한 법선은 수치 오차로 보고 면의 법선에 맞춘다. */
const FACE_TOLERANCE = Math.cos((0.8 * Math.PI) / 180);

const BOX_NORMALS = [
  vec3(1, 0, 0),
  vec3(-1, 0, 0),
  vec3(0, 1, 0),
  vec3(0, -1, 0),
  vec3(0, 0, 1),
  vec3(0, 0, -1),
];

interface Surface {
  normals: readonly Vec3[];
  /** 이웃 조각과 맞닿아 가려진 면의 법선. 플레이어가 실제로 닿을 수 없다. */
  hidden: readonly Vec3[];
  shape: Shape;
}

/**
 * 스윕이 알려 준 법선에 해당하는 실제 면의 법선을 찾는다. 진짜 모서리에 닿았으면 undefined.
 * 이음새에서는 보이는 면과 가려진 면 사이의 모서리에 걸릴 수 있는데, 이때는 보이는 면으로 본다.
 */
function findFace(raw: Vec3, { normals, hidden }: Surface): Vec3 | undefined {
  const face = normals.find((normal) => dot(normal, raw) > FACE_TOLERANCE);
  if (face) return face;
  for (const cap of hidden) {
    for (const normal of normals) {
      if (hidden.includes(normal)) continue;
      // raw = a * normal + b * cap 을 풀어 두 면 사이(a, b > 0)인지 본다.
      const c = dot(normal, cap);
      const det = 1 - c * c;
      if (det < 1e-3) continue;
      const a = (dot(raw, normal) - c * dot(raw, cap)) / det;
      const b = (dot(raw, cap) - c * dot(raw, normal)) / det;
      const rest = addScaled(addScaled(raw, normal, -a), cap, -b);
      if (a > 0.1 && b > 0 && length(rest) < 0.03) return normal;
    }
  }
  return undefined;
}

/** 같은 자리에서 마주 보는 두 면은 같은 열쇠를 갖는다. */
function faceKey({ points }: Face): string {
  const { x, y, z } = centroid(points);
  return [x, y, z].map((v) => Math.round(v * 1000)).join();
}

export interface SweepHit {
  /** 이동량 중 부딪히기 전까지의 비율(0~1) */
  fraction: number;
  /** 면에서 바깥으로 나오는 방향 */
  normal: Vec3;
  /** 모서리가 아니라 평평한 면에 닿았는지 */
  onFace: boolean;
  shape: Shape;
}

/** 플레이어 이동이 필요로 하는 충돌 검사. 위치는 모두 캡슐 중심이다. */
export interface CapsuleCollider {
  sweep(center: Vec3, motion: Vec3): SweepHit | null;
  /** 면에서 최소 gap만큼 떨어진 위치를 돌려준다. */
  separate(center: Vec3, gap: number): Vec3;
}

/** Rapier를 충돌 검사용으로만 감싼다. 강체는 만들지 않는다. */
export class CollisionWorld implements CapsuleCollider, SurfaceRaycaster {
  private readonly world: RAPIER.World;
  private readonly capsule: RAPIER.Capsule;
  private readonly halfSegment: number;
  private readonly radius: number;
  private readonly surfaces = new Map<number, Surface>();

  private constructor(radius: number, height: number) {
    this.radius = radius;
    this.halfSegment = height / 2 - radius;
    this.capsule = new RAPIER.Capsule(this.halfSegment, radius);
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  }

  static async create(
    shapes: readonly Shape[],
    capsule: { capsuleRadius: number; capsuleHeight: number },
  ): Promise<CollisionWorld> {
    await RAPIER.init();
    const world = new CollisionWorld(capsule.capsuleRadius, capsule.capsuleHeight);
    world.add(shapes);
    world.refresh();
    return world;
  }

  get colliderCount(): number {
    return this.world.colliders.len();
  }

  /** 충돌체를 만들고, 그것들을 없애는 함수를 돌려준다. refresh를 불러야 검사에 반영된다. */
  add(shapes: readonly Shape[]): () => void {
    const added: RAPIER.Collider[] = [];
    const ramps = shapes.filter(isRamp).map((ramp) => ({ ramp, faces: rampFaces(ramp) }));
    const faceCounts = new Map<string, number>();
    for (const face of ramps.flatMap(({ faces }) => faces)) {
      const key = faceKey(face);
      faceCounts.set(key, (faceCounts.get(key) ?? 0) + 1);
    }
    for (const { ramp, faces } of ramps) {
      const hidden = faces.filter((face) => faceCounts.get(faceKey(face))! > 1);
      added.push(
        this.addRamp(
          ramp,
          faces.map((face) => face.normal),
          hidden.map((face) => face.normal),
        ),
      );
    }
    for (const shape of shapes) if (!isRamp(shape)) added.push(...this.addBox(shape));
    return () => {
      for (const collider of added) {
        this.surfaces.delete(collider.handle);
        this.world.removeCollider(collider, false);
      }
    };
  }

  /** 넣고 뺀 충돌체를 레이캐스트와 스윕에 반영한다. */
  refresh(): void {
    this.world.step();
  }

  /** 맞은 면까지의 거리. 없으면 null. direction은 길이 1이어야 한다. */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number): number | null {
    return this.raycastSurface(origin, direction, maxDistance)?.distance ?? null;
  }

  raycastSurface(origin: Vec3, direction: Vec3, maxDistance: number): SurfaceHit | null {
    const ray = new RAPIER.Ray(origin, direction);
    const hit = this.world.castRayAndGetNormal(ray, maxDistance, true);
    if (!hit) return null;
    const { x, y, z } = hit.normal;
    return { distance: hit.timeOfImpact, normal: vec3(x, y, z) };
  }

  sweep(center: Vec3, motion: Vec3): SweepHit | null {
    // stopAtPenetration=false: 이미 닿아 있어도 면을 따라가거나 벗어나는 이동은 막지 않는다.
    const hit = this.world.castShape(center, NO_ROTATION, motion, this.capsule, 0, 1, false);
    if (!hit) return null;
    const surface = this.surfaces.get(hit.collider.handle)!;
    const { x, y, z } = hit.normal1;
    const raw = vec3(x, y, z);
    const face = findFace(raw, surface);
    return {
      fraction: hit.time_of_impact,
      normal: face ?? raw,
      onFace: face !== undefined,
      shape: surface.shape,
    };
  }

  sweepSphere(from: Vec3, motion: Vec3, radius: number): number {
    const ball = new RAPIER.Ball(radius);
    return this.world.castShape(from, NO_ROTATION, motion, ball, 0, 1, true)?.time_of_impact ?? 1;
  }

  separate(center: Vec3, gap: number): Vec3 {
    let result = center;
    const inflated = new RAPIER.Capsule(this.halfSegment, this.radius + gap);
    for (let i = 0; i < 4; i++) {
      let deepest = gap * 0.5;
      let push: Vec3 | null = null;
      this.world.intersectionsWithShape(result, NO_ROTATION, inflated, (collider) => {
        const contact = collider.contactShape(this.capsule, result, NO_ROTATION, gap);
        if (contact && contact.distance < deepest) {
          deepest = contact.distance;
          push = scale(contact.normal2, contact.distance - gap);
        }
        return true;
      });
      if (!push) break;
      result = addScaled(result, push, 1);
    }
    return result;
  }

  private addBox(box: BoxShape): RAPIER.Collider[] {
    const { base, size } = box;
    const colliders: RAPIER.Collider[] = [];
    for (const x of splitSpan(base.x, size.x)) {
      for (const y of splitSpan(base.y + size.y / 2, size.y)) {
        for (const z of splitSpan(base.z, size.z)) {
          const collider = this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(x.half, y.half, z.half).setTranslation(
              x.center,
              y.center,
              z.center,
            ),
          );
          this.surfaces.set(collider.handle, {
            normals: BOX_NORMALS,
            hidden: BOX_NORMALS.filter(
              (n) => x.isHidden(n.x) || y.isHidden(n.y) || z.isHidden(n.z),
            ),
            shape: box,
          });
          colliders.push(collider);
        }
      }
    }
    return colliders;
  }

  private addRamp(ramp: RampShape, normals: Vec3[], hidden: Vec3[]): RAPIER.Collider {
    const points = ramp.sections.flat();
    // 꼭짓점을 중심 기준으로 넣어야 원점에서 먼 곳에서도 정밀도가 유지된다.
    const center = centroid(points);
    const local = new Float32Array(
      points.flatMap((p) => [p.x - center.x, p.y - center.y, p.z - center.z]),
    );
    const desc = RAPIER.ColliderDesc.convexHull(local);
    if (!desc) throw new Error('경사로 모양이 올바르지 않습니다');
    const collider = this.world.createCollider(
      desc.setTranslation(center.x, center.y, center.z),
    );
    this.surfaces.set(collider.handle, {
      normals,
      hidden,
      shape: ramp,
    });
    return collider;
  }
}
