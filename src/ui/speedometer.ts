import type { config } from '../config';
import type { BhopResult } from '../physics/player';
import { horizontalSpeed, length, type Vec3 } from '../physics/vec3';

const toKmh = (metersPerSecond: number) => metersPerSecond * 3.6;

/** 느리면 흰색, 빨라질수록 노랑을 거쳐 빨강이 된다. */
export function speedColor(kmh: number, hotKmh: number): string {
  const t = Math.min(1, Math.max(0, kmh / hotKmh));
  return `hsl(${Math.round(60 - 55 * t)} 100% ${Math.round(100 - 42 * Math.min(1, t * 1.6))}%)`;
}

export function formatGain(gainMetersPerSecond: number): string {
  const kmh = Math.round(toKmh(gainMetersPerSecond));
  return kmh < 0 ? `${kmh}` : `+${Math.abs(kmh)}`;
}

/** 현재 속도, 최고 속도, 버니합 증감을 표시한다. */
export class Speedometer {
  private readonly speedText = document.createElement('div');
  private readonly bestText = document.createElement('div');
  private readonly gainText = document.createElement('div');
  private best = { horizontal: 0, total: 0 };
  private shownBhop = 0;
  private gainTimeLeft = 0;

  constructor(
    root: HTMLElement,
    private readonly settings: typeof config.hud,
    private readonly options: { showTotalSpeed: boolean },
  ) {
    this.speedText.className = 'speed';
    this.bestText.className = 'best';
    this.gainText.className = 'gain';
    root.append(this.gainText, this.speedText, this.bestText);
  }

  update(velocity: Vec3, bhop: BhopResult | null, frameTime: number): void {
    const horizontal = toKmh(horizontalSpeed(velocity));
    const total = toKmh(length(velocity));
    this.best.horizontal = Math.max(this.best.horizontal, horizontal);
    this.best.total = Math.max(this.best.total, total);

    const { showTotalSpeed } = this.options;
    const speed = showTotalSpeed ? total : horizontal;
    const best = showTotalSpeed ? this.best.total : this.best.horizontal;
    this.speedText.textContent = `${Math.round(speed)}`;
    this.speedText.style.color = speedColor(speed, this.settings.hotSpeedKmh);
    this.bestText.textContent = `km/h\n최고 ${Math.round(best)}`;

    this.gainTimeLeft -= frameTime;
    if (bhop && bhop.count !== this.shownBhop) {
      this.shownBhop = bhop.count;
      this.gainTimeLeft = this.settings.bhopGainTime;
      this.gainText.textContent = formatGain(bhop.gain);
      this.gainText.classList.toggle('loss', this.gainText.textContent.startsWith('-'));
    }
    this.gainText.hidden = this.gainTimeLeft <= 0;
  }
}
