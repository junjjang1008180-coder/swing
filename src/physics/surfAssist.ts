import type { config } from '../config';
import { centroid, isRamp, type RampShape } from '../world/shapes';
import type { SweepHit } from './collisionWorld';
import { addScaled, cross, dot, length, normalize, projectOnPlane, vec3, type Vec3 } from './vec3';

/**
 * 설 수 없는 경사(서핑, 벽면)를 쉽게 타게 돕는다.
 * 바깥쪽을 누르지 않는 한 면에 붙어 거의 내려가지 않고, 이동 키를 누르면 경사가 뻗은 방향으로 가속한다.
 */
export class SurfAssist {
  private normal: Vec3 | null = null;
  private axis: Vec3 = vec3(0, 0, 0);

  constructor(private readonly settings: typeof config.surf) {}

  /** 타고 있는 면의 바깥쪽 법선. 타고 있지 않으면 null. */
  get riding(): Vec3 | null {
    return this.normal;
  }

  reset(): void {
    this.normal = null;
  }

  update(
    velocity: Vec3,
    contacts: readonly SweepHit[],
    { wishDir, gravity }: { wishDir: Vec3 | null; gravity: number },
    dt: number,
  ): Vec3 {
    const hit = contacts.findLast(({ shape, onFace }) => onFace && isSteep(shape));
    if (hit) {
      const [a, b] = (hit.shape as RampShape).sections;
      this.normal = hit.normal;
      this.axis = normalize(projectOnPlane(addScaled(centroid(b), centroid(a), -1), hit.normal));
    } else {
      this.normal = null;
    }

    const { normal, axis } = this;
    if (!normal) return velocity;
    const outward = normalize(vec3(normal.x, 0, normal.z));
    // 바깥으로 벗어나려는 입력은 돕지 않는다.
    if (wishDir && dot(wishDir, outward) > 0.5) return velocity;

    const { slide, damping, keep, accel, speed } = this.settings;
    const sideways = cross(normal, axis);
    let result = velocity;
    // 옆으로 미끄러지게 하는 중력을 줄이고, 이미 생긴 옆 속도도 줄인다.
    result = addScaled(result, sideways, gravity * sideways.y * (1 - slide) * dt);
    const before = length(result);
    result = addScaled(result, sideways, -dot(result, sideways) * (1 - Math.exp(-damping * dt)));
    const lost = before - length(result);

    // 키를 놓고 있으면 가던 방향으로 붙어서 가고, 더 가속하지는 않는다.
    const along = wishDir ? dot(wishDir, axis) : 0;
    const forward = (wishDir ? along : dot(result, axis)) < 0 ? vec3(-axis.x, -axis.y, -axis.z) : axis;
    // 옆으로 미끄러지던 속도를 버리지 않고 앞으로 돌린다.
    result = addScaled(result, forward, lost * keep * (wishDir ? Math.abs(along) : 1));
    const missing = speed - dot(result, forward);
    if (missing > 0) {
      result = addScaled(result, forward, Math.min(missing, accel * Math.abs(along) * dt));
    }
    return result;
  }
}

const isSteep = (shape: SweepHit['shape']): boolean =>
  isRamp(shape) && (shape.ramp === 'surf' || shape.ramp === 'wall');
