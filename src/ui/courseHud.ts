import type { CourseRun } from '../game/courseRun';

export function formatTime(seconds: number): string {
  // 표시값이 실제보다 빨라 보이지 않도록 버리지 않고 반올림한다.
  const hundredths = Math.round(seconds * 100);
  const minutes = Math.floor(hundredths / 6000);
  const rest = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${minutes}:${rest}`;
}

/** 화면 위쪽의 기록 시간 */
export class CourseHud {
  private readonly time = document.createElement('div');
  private readonly note = document.createElement('div');

  constructor(root: HTMLElement) {
    this.time.className = 'time';
    this.note.className = 'note';
    root.append(this.time, this.note);
  }

  update(run: CourseRun): void {
    this.time.textContent = formatTime(run.time);
    this.time.classList.toggle('finished', run.state === 'finished');
    this.note.textContent = this.noteFor(run);
  }

  private noteFor({ state, best, isBest }: CourseRun): string {
    const record = best === null ? '' : `최고 ${formatTime(best)}`;
    if (state === 'ready') return ['출발하면 시간이 갑니다', record].filter(Boolean).join(' · ');
    if (state === 'finished') return `${isBest ? '최고 기록!' : record} · R로 다시 도전`;
    return record;
  }
}
