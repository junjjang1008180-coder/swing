import { addScaled, cross, scale, vec3, type Vec3 } from './vec3';

export type Hand = 'left' | 'right';

export interface SurfaceHit {
  distance: number;
  normal: Vec3;
}

export interface SurfaceRaycaster {
  raycastSurface(origin: Vec3, direction: Vec3, maxDistance: number): SurfaceHit | null;
}

export interface HookTarget {
  point: Vec3;
  /** 화면 중앙이 빗나가 손 쪽에서 찾아낸 곳인지 */
  assisted: boolean;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const RING_STEP_DEG = 2.5;
const SPREAD_DEG = [0, 20, -20, 40, -40, 60, -60, 80, -80];

/** 화면 중앙을 먼저 보고, 빗나가면 해당 손 쪽을 중앙에서 가까운 곳부터 찾는다. */
export function findHook(
  world: SurfaceRaycaster,
  eye: Vec3,
  yaw: number,
  pitch: number,
  hand: Hand,
  settings: { maxLength: number; assistDeg: number },
): HookTarget | null {
  const forward = vec3(
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  );
  const center = world.raycastSurface(eye, forward, settings.maxLength);
  if (center) return { point: addScaled(eye, forward, center.distance), assisted: false };

  const right = vec3(Math.cos(yaw), 0, -Math.sin(yaw));
  const up = cross(right, forward);
  const side = scale(right, hand === 'right' ? 1 : -1);
  for (let ring = RING_STEP_DEG; ring <= settings.assistDeg; ring += RING_STEP_DEG) {
    for (const spread of SPREAD_DEG) {
      const sideways = addScaled(
        scale(side, Math.cos(rad(spread))),
        up,
        Math.sin(rad(spread)),
      );
      const direction = addScaled(
        scale(forward, Math.cos(rad(ring))),
        sideways,
        Math.sin(rad(ring)),
      );
      const hit = world.raycastSurface(eye, direction, settings.maxLength);
      // 옆을 찾을 때 바닥에 걸리면 오히려 방해가 되므로 위를 향한 면은 건너뛴다.
      if (hit && hit.normal.y < 0.7) {
        return { point: addScaled(eye, direction, hit.distance), assisted: true };
      }
    }
  }
  return null;
}
