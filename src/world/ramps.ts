import { vec3, type Vec3 } from '../physics/vec3';
import type { RampKind, RampShape } from './shapes';

/** 한 조각의 최대 길이. 충돌 계산이 정확한 크기로 유지한다. */
const MAX_PIECE = 25;
/** 휘어진 경사로에서 이웃한 조각의 최대 각도 차이 */
const LAUNCH_BEND_DEG = 3;
const CORNER_BEND_DEG = 5;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** 경사로의 시작점(바닥 한가운데)과 나아가는 방향. yaw 0은 -Z 방향. */
export interface Placement {
  at: Vec3;
  yaw?: number;
}

/** 시작점 기준 좌표(오른쪽, 위, 앞)를 월드 좌표로 바꾼다. */
function placer({ at, yaw = 0 }: Placement): (right: number, up: number, forward: number) => Vec3 {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return (right, up, forward) =>
    vec3(at.x + cos * right - sin * forward, at.y + up, at.z - sin * right - cos * forward);
}

function connect(ramp: RampKind, sections: readonly Vec3[][]): RampShape[] {
  return sections.slice(1).map((end, i) => ({ ramp, sections: [sections[i]!, end] }));
}

/** 0부터 size까지를 MAX_PIECE 이하로 나눈 경계들 */
function cuts(size: number): number[] {
  const count = Math.ceil(size / MAX_PIECE);
  return Array.from({ length: count + 1 }, (_, i) => (size * i) / count);
}

/** 옆에서 본 윤곽(거리, 높이)을 좌우로 늘인 경사로 */
function profileRamp(
  ramp: RampKind,
  placement: Placement,
  width: number,
  profile: readonly { forward: number; up: number }[],
): RampShape[] {
  const place = placer(placement);
  const columns = cuts(width).map((x) => x - width / 2);
  return columns.slice(1).flatMap((right, i) => {
    const left = columns[i]!;
    return connect(
      ramp,
      profile.map(({ forward, up }) => [
        place(left, 0, forward),
        place(right, 0, forward),
        place(right, up, forward),
        place(left, up, forward),
      ]),
    );
  });
}

export interface RampSize {
  angleDeg?: number;
  /** 나아가는 방향의 수평 길이 */
  length: number;
  /** 수평 폭 */
  width: number;
}

/** 완만한 경사: 앞으로 가며 올라간다. */
export function gentleRamp(
  placement: Placement,
  { angleDeg = 20, length, width }: RampSize,
): RampShape[] {
  const slope = Math.tan(rad(angleDeg));
  return profileRamp(
    'gentle',
    placement,
    width,
    cuts(length).map((forward) => ({ forward, up: forward * slope })),
  );
}

/** 점프대: 평지에서 시작해 끝에서 angleDeg가 되도록 위로 휜다. */
export function launchRamp(
  placement: Placement,
  { angleDeg = 35, length, width }: RampSize,
): RampShape[] {
  const count = Math.max(Math.ceil(angleDeg / LAUNCH_BEND_DEG), Math.ceil(length / MAX_PIECE));
  const radius = length / Math.sin(rad(angleDeg));
  const profile = Array.from({ length: count + 1 }, (_, i) => {
    const angle = rad((angleDeg * i) / count);
    return { forward: radius * Math.sin(angle), up: radius * (1 - Math.cos(angle)) };
  });
  return profileRamp('launch', placement, width, profile);
}

/** 서핑 경사: 가운데가 솟은 양면 경사. 옆면을 타고 앞으로 간다. fall만큼 내려가며 이어진다. */
export function surfRamp(
  placement: Placement,
  { angleDeg = 50, length, width, fall = 0 }: RampSize & { fall?: number },
): RampShape[] {
  const place = placer(placement);
  const height = (width / 2) * Math.tan(rad(angleDeg));
  return connect(
    'surf',
    cuts(length).map((forward) => {
      const up = (-fall * forward) / length;
      return [
        place(-width / 2, up, forward),
        place(width / 2, up, forward),
        place(0, up + height, forward),
      ];
    }),
  );
}

/** 벽면 경사: 오른쪽 건물 벽에 기댄 경사. 시작점은 벽 바로 아래다. */
export function wallRamp(
  placement: Placement,
  { angleDeg = 60, length, width }: RampSize,
): RampShape[] {
  const place = placer(placement);
  const height = width * Math.tan(rad(angleDeg));
  return connect(
    'wall',
    cuts(length).map((forward) => [
      place(-width, 0, forward),
      place(0, 0, forward),
      place(0, height, forward),
    ]),
  );
}

/** 벽면 경사를 왼쪽으로 돌리는 코너. 시작점은 벽 바로 아래이고 radius는 벽까지의 반지름이다. */
export function wallCorner(
  placement: Placement,
  {
    angleDeg = 60,
    width,
    radius,
    turnDeg = 90,
  }: { angleDeg?: number; width: number; radius: number; turnDeg?: number },
): RampShape[] {
  const place = placer(placement);
  const height = width * Math.tan(rad(angleDeg));
  const count = Math.ceil(turnDeg / CORNER_BEND_DEG);
  const sections = Array.from({ length: count + 1 }, (_, i) => {
    const angle = rad((turnDeg * i) / count);
    const at = (distance: number, up: number) =>
      place(distance * Math.cos(angle) - radius, up, distance * Math.sin(angle));
    return [at(radius - width, 0), at(radius, 0), at(radius, height)];
  });
  return connect('wall', sections);
}
