import type { config } from '../config';

type Config = typeof config;

export interface Tunable {
  label: string;
  section: 'player' | 'rope';
  key: string;
  min: number;
  max: number;
  step: number;
}

export const tunables: readonly Tunable[] = [
  { label: '중력', section: 'player', key: 'gravity', min: 10, max: 45, step: 0.5 },
  { label: '로프 최대 길이', section: 'rope', key: 'maxLength', min: 20, max: 120, step: 1 },
  { label: '로프 감는 속도', section: 'rope', key: 'reelSpeed', min: 0, max: 45, step: 0.5 },
  { label: '공중에서 도는 힘', section: 'player', key: 'airTurn', min: 0, max: 60, step: 1 },
  { label: '공중 목표 속도 상한', section: 'player', key: 'airSpeedCap', min: 0.1, max: 3, step: 0.05 },
  { label: '공중 가속 계수', section: 'player', key: 'airAccel', min: 1, max: 40, step: 0.5 },
  { label: '버니합 한 번에 느는 속도', section: 'player', key: 'hopGain', min: 0, max: 5, step: 0.1 },
  { label: '버니합 판정 시간', section: 'player', key: 'bhopWindow', min: 0.02, max: 0.3, step: 0.01 },
];

/** 플레이 중에 config 값을 바꾸고, 원래 값과의 차이를 기억한다. */
export class Tuning {
  private readonly defaults: number[];

  constructor(private readonly config: Config) {
    this.defaults = tunables.map((item) => this.get(item));
  }

  get({ section, key }: Tunable): number {
    return (this.config[section] as Record<string, number>)[key]!;
  }

  set({ section, key }: Tunable, value: number): void {
    (this.config[section] as Record<string, number>)[key] = value;
  }

  isChanged(item: Tunable): boolean {
    return this.get(item) !== this.defaults[tunables.indexOf(item)];
  }

  reset(): void {
    tunables.forEach((item, i) => this.set(item, this.defaults[i]!));
  }

  /** config.ts에 붙여 넣을 수 있게 바뀐 값만 구역별로 적는다. */
  toConfigText(): string {
    const changed = tunables.filter((item) => this.isChanged(item));
    if (changed.length === 0) return '// 바뀐 값 없음';
    return (['player', 'rope'] as const)
      .map((section) => ({ section, items: changed.filter((item) => item.section === section) }))
      .filter(({ items }) => items.length > 0)
      .map(({ section, items }) => {
        const lines = items.map(
          (item) =>
            `    ${item.key}: ${this.get(item)}, // ${item.label}, 이전 ${this.defaults[tunables.indexOf(item)]}`,
        );
        return [`  ${section}: {`, ...lines, '  },'].join('\n');
      })
      .join('\n');
  }
}
