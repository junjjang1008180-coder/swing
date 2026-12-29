import { config } from '../config';
import type { Hand } from '../physics/hookAim';
import type { BhopResult } from '../physics/player';
import type { Rope } from '../physics/rope';
import { addScaled, length, type Vec3 } from '../physics/vec3';

/** 소리나 흔들림을 낼 순간 */
export type Moment =
  | { kind: 'fire' }
  | { kind: 'hook' }
  /** impact는 바닥에 부딪혀 잃은 속도(m/s) */
  | { kind: 'land'; impact: number }
  /** gain은 지난 점프 때보다 얻은 속도(m/s) */
  | { kind: 'bhop'; gain: number }
  | { kind: 'doubleJump' };

interface Watched {
  readonly velocity: Vec3;
  readonly grounded: boolean;
  readonly lastBhop: BhopResult | null;
  readonly doubleJumps: number;
  readonly ropes: Readonly<Record<Hand, Rope | null>>;
}

const HANDS: readonly Hand[] = ['left', 'right'];

/** 물리를 건드리지 않고, 매 스텝의 플레이어 상태를 앞 스텝과 비교해 일어난 일을 알아낸다. */
export class Moments {
  /** 이번 스텝에 로프가 감기는 속도(m/s) */
  reelSpeed = 0;
  private velocity: Vec3;
  private grounded: boolean;
  private bhops: number;
  private doubleJumps: number;
  private readonly held = { left: false, right: false };
  private readonly ropes: Record<Hand, { rope: Rope; length: number } | null> = {
    left: null,
    right: null,
  };

  constructor(private readonly player: Watched) {
    this.velocity = player.velocity;
    this.grounded = player.grounded;
    this.bhops = player.lastBhop?.count ?? 0;
    this.doubleJumps = player.doubleJumps;
  }

  step(hooks: Readonly<Record<Hand, boolean>>, dt: number): Moment[] {
    const { velocity, grounded, lastBhop, doubleJumps, ropes } = this.player;
    const moments: Moment[] = [];

    this.reelSpeed = 0;
    for (const hand of HANDS) {
      if (hooks[hand] && !this.held[hand]) moments.push({ kind: 'fire' });
      this.held[hand] = hooks[hand];
      const rope = ropes[hand];
      const before = this.ropes[hand];
      if (rope && rope !== before?.rope) {
        moments.push({ kind: 'hook' });
      } else if (rope && before) {
        // 느슨한 줄은 한 번에 거둬들이므로 실제 감는 속도까지만 센다.
        const reeled = Math.min(config.rope.reelSpeed, (before.length - rope.length) / dt);
        if (reeled > 0.01) this.reelSpeed = Math.max(this.reelSpeed, reeled);
      }
      this.ropes[hand] = rope && { rope, length: rope.length };
    }

    if (grounded && !this.grounded) {
      moments.push({ kind: 'land', impact: length(addScaled(this.velocity, velocity, -1)) });
    }
    if (lastBhop && lastBhop.count !== this.bhops) {
      moments.push({ kind: 'bhop', gain: lastBhop.gain });
      this.bhops = lastBhop.count;
    }
    if (doubleJumps !== this.doubleJumps) {
      moments.push({ kind: 'doubleJump' });
      this.doubleJumps = doubleJumps;
    }
    this.velocity = { ...velocity };
    this.grounded = grounded;
    return moments;
  }
}
