import type { Vec3 } from '../physics/vec3';
import type { Challenge } from '../world/challenges';
import { ChallengeRun, medalFor, type ChallengeEvent, type Medal } from './challengeRun';
import { GhostRecorder, ghostAt, type GhostSample } from './ghost';
import type { SavedRecord, SaveStore } from './saveStore';

export interface ChallengeResult {
  time: number;
  medal: Medal | null;
  isBest: boolean;
  /** 이번에 끝내기 전의 최고 기록 */
  previous: number | null;
}

/** 도전의 진행에 최고 기록과 고스트를 연결한다. */
export class ChallengeMode {
  readonly run: ChallengeRun;
  result: ChallengeResult | null = null;
  /** 시작할 때의 최고 기록. 비교와 고스트에 쓴다. */
  rival: SavedRecord | null = null;
  private recorder = new GhostRecorder();

  /** keyOf는 코스와 물리 수치가 같을 때만 같은 저장 이름을 돌려준다. */
  constructor(
    readonly challenges: readonly Challenge[],
    private readonly store: SaveStore,
    private readonly keyOf: (challenge: Challenge) => string,
  ) {
    this.run = new ChallengeRun(challenges);
  }

  best(challenge: Challenge): SavedRecord | null {
    return this.store.record(this.keyOf(challenge));
  }

  /** 고스트가 있는 자리. back은 화면이 물리보다 늦는 시간(초)이다. */
  ghostPose(back = 0): (GhostSample & { velocity: Vec3 }) | null {
    const { state, time } = this.run;
    const data = this.rival?.ghost;
    return data && (state === 'running' || state === 'ready') ? ghostAt(data, Math.max(0, time - back)) : null;
  }

  update(player: GhostSample, dt: number): ChallengeEvent | null {
    const event = this.run.update(player.position, dt);
    if (event === 'started') {
      this.result = null;
      this.recorder = new GhostRecorder();
      this.rival = this.best(this.run.active!);
    }
    if (this.run.state === 'running' || event === 'finished') {
      this.recorder.sample(this.run.time, player);
    }
    if (event === 'finished') this.finish();
    return event;
  }

  retry(): void {
    this.run.retry();
    this.result = null;
    this.rival = this.run.active && this.best(this.run.active);
  }

  quit(): void {
    this.run.quit();
    this.result = null;
    this.rival = null;
  }

  private finish(): void {
    const { time, splits, active } = this.run;
    const previous = this.rival?.time ?? null;
    const isBest = previous === null || time < previous;
    this.result = { time, medal: medalFor(active!.medals, time), isBest, previous };
    if (isBest) {
      this.store.setRecord(this.keyOf(active!), { time, splits: [...splits], ghost: this.recorder.data });
    }
  }
}
