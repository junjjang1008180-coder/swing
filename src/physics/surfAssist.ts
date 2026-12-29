import type { config } from '../config';
import { centroid, isRamp, type RampShape } from '../world/shapes';
import type { SweepHit } from './collisionWorld';
import { addScaled, cross, dot, normalize, projectOnPlane, vec3, type Vec3 } from './vec3';

/**
 * 설 수 없는 경사(서핑, 벽면)를 쉽게 타게 돕는다.
 * 이동 키를 누르고 있으면 옆으로 미끄러지는 것을 줄이고, 경사가 뻗은 방향으로 가속한다.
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
    if (!normal || !wishDir) return velocity;
    const outward = normalize(vec3(normal.x, 0, normal.z));
    // 바깥으로 벗어나려는 입력은 돕지 않는다.
    if (dot(wishDir, outward) > 0.5) return velocity;

    const { slide, damping, accel, speed } = this.settings;
    const sideways = cross(normal, axis);
    let result = velocity;
    // 옆으로 미끄러지게 하는 중력을 줄이고, 이미 생긴 옆 속도도 줄인다.
    result = addScaled(result, sideways, gravity * sideways.y * (1 - slide) * dt);
    result = addScaled(result, sideways, -dot(result, sideways) * (1 - Math.exp(-damping * dt)));

    const along = dot(wishDir, axis);
    const forward = along < 0 ? vec3(-axis.x, -axis.y, -axis.z) : axis;
    const missing = speed - dot(result, forward);
    if (missing > 0) {
      result = addScaled(result, forward, Math.min(missing, accel * Math.abs(along) * dt));
    }
    return result;
  }
}

const isSteep = (shape: SweepHit['shape']): boolean =>
  isRamp(shape) && (shape.ramp === 'surf' || shape.ramp === 'wall');
