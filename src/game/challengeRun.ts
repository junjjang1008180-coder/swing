import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import type { Challenge, Medals } from '../world/challenges';

export type Medal = 'gold' | 'silver' | 'bronze';
export type ChallengeEvent = 'started' | 'checkpoint' | 'finished';

export function medalFor(medals: Medals, time: number): Medal | null {
  return (['gold', 'silver', 'bronze'] as const).find((medal) => time <= medals[medal]) ?? null;
}

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** 빛기둥에 닿았는지. 옥상 아래 도로에서는 닿지 않는다. */
export function touches(point: Vec3, position: Vec3): boolean {
  const { radius, below, above } = config.challenge;
  const height = position.y - point.y;
  return flat(point, position) < radius && height > -below && height < above;
}

/** 기록 도전의 진행. 시작점에 닿으면 시작하고 체크포인트를 순서대로 지나야 끝난다. */
export class ChallengeRun {
  state: 'idle' | 'ready' | 'running' | 'finished' = 'idle';
  active: Challenge | null = null;
  time = 0;
  /** 다음에 지나야 할 점의 번호 */
  next = 1;
  /** 점마다 지난 시각 */
  splits: number[] = [];
  /** 방금 그만둔 도전. 시작점을 벗어나야 다시 시작할 수 있다. */
  private left: Challenge | null = null;

  constructor(private readonly challenges: readonly Challenge[]) {}

  update(position: Vec3, dt: number): ChallengeEvent | null {
    if (this.left && !touches(this.left.points[0]!, position)) this.left = null;

    if (this.state === 'ready') {
      if (flat(this.active!.points[0]!, position) < config.challenge.moveToStart) return null;
      this.state = 'running';
      return 'started';
    }
    if (this.state !== 'running') {
      const touched = this.challenges.find((c) => c !== this.left && touches(c.points[0]!, position));
      if (!touched) return null;
      this.begin(touched, 'running');
      return 'started';
    }

    this.time += dt;
    const { points } = this.active!;
    if (!touches(points[this.next]!, position)) return null;
    this.splits.push(this.time);
    this.next++;
    if (this.next < points.length) return 'checkpoint';
    this.state = 'finished';
    return 'finished';
  }

  /** 시작점에서 다시 한다. 움직이면 시간이 간다. */
  retry(): void {
    if (this.active) this.begin(this.active, 'ready');
  }

  quit(): void {
    this.left = this.active;
    this.active = null;
    this.state = 'idle';
  }

  private begin(challenge: Challenge, state: 'ready' | 'running'): void {
    this.active = challenge;
    this.state = state;
    this.time = 0;
    this.next = 1;
    this.splits = [];
  }
}
