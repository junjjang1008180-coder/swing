import { config } from '../config';
import { horizontalSpeed, type Vec3 } from '../physics/vec3';

/**
 * 화면 효과에 쓰는 빠르기(m/s). 보통 점프로 오르내리는 만큼은 빼서,
 * 뛸 때마다 시야와 속도선이 출렁이지 않고 높은 곳에서 떨어질 때만 더해진다.
 */
export function feltSpeed(velocity: Vec3): number {
  const fall = Math.max(0, Math.abs(velocity.y) - config.player.jumpSpeed);
  return Math.hypot(horizontalSpeed(velocity), fall);
}

/** 이 빠르기에서의 시야각(도). 달리기보다 빨라지면 base에서 넓어진다. */
export function speedFov(base: number, speed: number): number {
  const { fastFovExtraDeg, fastFovSpeed, fastFovCurve, maxFov } = config.view;
  const { runSpeed } = config.player;
  const fast = Math.min(1, Math.max(0, (speed - runSpeed) / (fastFovSpeed - runSpeed)));
  return Math.min(maxFov, base + fastFovExtraDeg * fast ** fastFovCurve);
}
