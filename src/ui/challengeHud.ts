import type { ChallengeMode, ChallengeResult } from '../game/challengeMode';
import type { Medal } from '../game/challengeRun';
import type { Vec3 } from '../physics/vec3';
import type { Challenge } from '../world/challenges';
import { formatTime } from './courseHud';

/** 체크포인트를 지난 뒤 차이를 보여주는 시간(초) */
const SPLIT_TIME = 3;

export const medalNames: Record<Medal, string> = { gold: '금메달', silver: '은메달', bronze: '동메달' };
export const medalColors: Record<Medal, string> = { gold: '#ffd23c', silver: '#dfe7f0', bronze: '#e0935a' };

const difference = (seconds: number) => `${seconds < 0 ? '-' : '+'}${Math.abs(seconds).toFixed(2)}초`;

/** yaw로 바라볼 때 to가 있는 쪽. 정면이 0이고 오른쪽이 양수다. */
export function relativeBearing(from: Vec3, yaw: number, to: Vec3): number {
  const angle = Math.atan2(to.x - from.x, -(to.z - from.z)) + yaw;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function challengeNote({ time, medal, isBest, previous }: ChallengeResult): string {
  const award = medal ? medalNames[medal] : '메달 없음';
  if (previous === null) return `${award} · 첫 기록!`;
  const change = `(${difference(time - previous)})`;
  return isBest ? `${award} · 최고 기록! ${change}` : `${award} · 최고 ${formatTime(previous)} ${change}`;
}

export function medalTimes({ medals }: Challenge): string {
  return `금 ${formatTime(medals.gold)} · 은 ${formatTime(medals.silver)} · 동 ${formatTime(medals.bronze)}`;
}

/** 도전 중의 시간, 다음 체크포인트의 방향과 거리, 결과 */
export class ChallengeHud {
  private readonly box = document.createElement('div');
  private readonly time = document.createElement('div');
  private readonly note = document.createElement('div');
  private readonly guide = document.createElement('div');
  private readonly arrow = document.createElement('span');
  private readonly distance = document.createElement('span');
  private split = '';
  private splitLeft = 0;

  constructor(
    root: HTMLElement,
    private readonly mode: ChallengeMode,
    private readonly saveFailed: () => boolean,
  ) {
    this.time.className = 'time';
    this.note.className = 'note';
    this.guide.className = 'guide';
    this.arrow.textContent = '▲';
    this.guide.append(this.arrow, this.distance);
    this.box.append(this.time, this.note, this.guide);
    root.append(this.box);
  }

  /** 체크포인트를 지났을 때 최고 기록과의 차이를 잠깐 보여준다. */
  passCheckpoint(): void {
    const { splits } = this.mode.run;
    const rival = this.mode.rival?.splits[splits.length - 1];
    if (rival === undefined) return;
    this.split = difference(splits.at(-1)! - rival);
    this.splitLeft = SPLIT_TIME;
  }

  update(position: Vec3, yaw: number, dt: number): void {
    const { run, result, rival } = this.mode;
    this.box.hidden = run.active === null;
    if (!run.active) return;
    if (run.state === 'ready') this.splitLeft = 0;
    this.splitLeft = Math.max(0, this.splitLeft - dt);
    this.time.textContent = formatTime(run.time);
    this.time.classList.toggle('finished', run.state === 'finished');
    this.guide.hidden = run.state === 'finished';
    if (result) {
      const lost = result.isBest && this.saveFailed() ? '\n저장하지 못해 새로고침하면 사라집니다' : '';
      this.note.textContent = `${run.active.name} · ${challengeNote(result)}\nR 다시 도전 · X 그만두기${lost}`;
      return;
    }
    const { points, name } = run.active;
    const best = rival ? ` · 최고 ${formatTime(rival.time)}` : '';
    const progress = run.state === 'ready' ? '움직이면 시작' : `${run.next - 1}/${points.length - 1}`;
    this.note.textContent = `${name} · ${progress}${best}${this.splitLeft > 0 ? `\n${this.split}` : ''}`;
    const goal = points[run.next]!;
    this.arrow.style.transform = `rotate(${relativeBearing(position, yaw, goal)}rad)`;
    this.distance.textContent = `${Math.round(Math.hypot(goal.x - position.x, goal.z - position.z))}m`;
  }
}
