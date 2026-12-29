import { addScaled, length, lerpVec3, scale, vec3, type Vec3 } from '../physics/vec3';

/** 경로를 저장하는 간격(초) */
const INTERVAL = 0.05;
/** 한 번 저장할 때 쓰는 숫자 수: x, y, z, yaw, 딛고 있는지 */
const STRIDE = 5;
/** 이보다 긴 도전은 고스트를 남기지 않는다(초). */
const MAX_TIME = 600;
/** 한 간격에 이보다 멀리 갔으면 부활한 것으로 본다(m). */
const JUMP_DISTANCE = 8;

const round = (value: number) => Math.round(value * 100) / 100;

export interface GhostSample {
  position: Vec3;
  yaw: number;
  /** 땅이나 벽을 딛고 있는지 */
  running: boolean;
}

/** 도전하는 동안의 이동 경로를 일정한 간격으로 기록한다. */
export class GhostRecorder {
  private readonly samples: number[] = [];

  /** 저장할 경로. 너무 길면 null. */
  get data(): number[] | null {
    return this.samples.length / STRIDE > MAX_TIME / INTERVAL ? null : this.samples;
  }

  sample(time: number, { position, yaw, running }: GhostSample): void {
    if (this.data === null) return;
    while ((this.samples.length / STRIDE) * INTERVAL <= time + 1e-6) {
      this.samples.push(round(position.x), round(position.y), round(position.z), round(yaw), running ? 1 : 0);
    }
  }
}

/** time초에 고스트가 있던 자리. 경로가 끝났으면 null. */
export function ghostAt(
  data: readonly number[],
  time: number,
): (GhostSample & { velocity: Vec3 }) | null {
  const count = data.length / STRIDE;
  const index = Math.floor(time / INTERVAL + 1e-6);
  if (index >= count) return null;
  const read = (i: number) => {
    const at = Math.min(i, count - 1) * STRIDE;
    return {
      position: vec3(data[at]!, data[at + 1]!, data[at + 2]!),
      yaw: data[at + 3]!,
      running: data[at + 4] === 1,
    };
  };
  const from = read(index);
  const to = read(index + 1);
  const moved = addScaled(to.position, from.position, -1);
  if (length(moved) > JUMP_DISTANCE) return { ...from, velocity: vec3(0, 0, 0) };

  const progress = Math.min(1, Math.max(0, time / INTERVAL - index));
  const turn = to.yaw - from.yaw;
  return {
    position: lerpVec3(from.position, to.position, progress),
    yaw: from.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * progress,
    running: from.running,
    velocity: scale(moved, 1 / INTERVAL),
  };
}
