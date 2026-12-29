import { config } from '../config';
import type { ChallengeMode } from '../game/challengeMode';
import { medalFor } from '../game/challengeRun';
import type { Collection } from '../game/collection';
import type { Vec3 } from '../physics/vec3';
import { TRIAL_HALF, type DistrictId } from '../world/districts';
import { topOf } from '../world/roofs';
import { medalColors } from './challengeHud';
import { formatTime } from './courseHud';
import { isRamp, type Scene } from '../world/shapes';

const COLORS: Record<DistrictId, string> = {
  home: '#c98d6b',
  office: '#6f94c4',
  site: '#cfa94a',
  tower: '#9a83c9',
};

/** 도시 위치를 size 크기의 지도 위 위치로 바꾼다. -Z가 위쪽이다. */
export function mapPoint({ x, z }: { x: number; z: number }, size: number): { x: number; y: number } {
  const scale = size / config.city.size;
  return { x: (x + config.city.size / 2) * scale, y: (z + config.city.size / 2) * scale };
}

/** M 키로 여는 도시 지도. 숨은 지름길은 그리지 않는다. */
export class CityMap {
  private readonly canvas = document.createElement('canvas');
  private readonly city: HTMLCanvasElement;
  private readonly size: number;

  constructor(
    private readonly root: HTMLElement,
    private readonly scene: Scene,
    private readonly collection: Collection,
    private readonly mode?: ChallengeMode,
  ) {
    this.size = Math.round(Math.min(innerWidth, innerHeight) * 0.86);
    const pixels = Math.min(devicePixelRatio, 2);
    for (const canvas of [this.canvas, (this.city = document.createElement('canvas'))]) {
      canvas.width = canvas.height = this.size * pixels;
      canvas.style.width = canvas.style.height = `${this.size}px`;
      canvas.getContext('2d')!.scale(pixels, pixels);
    }
    this.drawCity();
    root.append(this.canvas);
    root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  close(): void {
    this.root.hidden = true;
  }

  open(position: Vec3, yaw: number): void {
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, this.size, this.size);
    g.drawImage(this.city, 0, 0, this.size, this.size);
    this.drawLabels(g);
    for (const [i, item] of this.collection.items.entries()) {
      if (!this.collection.has(i)) continue;
      const { x, y } = mapPoint(item, this.size);
      g.fillStyle = '#7dffb0';
      g.fillRect(x - 4, y - 4, 8, 8);
    }

    this.drawChallenges(g);

    const { x, y } = mapPoint(position, this.size);
    g.save();
    g.translate(x, y);
    g.rotate(-yaw);
    g.beginPath();
    g.moveTo(0, -13);
    g.lineTo(9, 10);
    g.lineTo(0, 5);
    g.lineTo(-9, 10);
    g.closePath();
    g.fillStyle = '#ff4d3d';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.fill();
    g.stroke();
    g.restore();
    this.root.hidden = false;
  }

  /** 도전의 시작점, 이름, 최고 기록. 원의 색은 얻은 메달이다. */
  private drawChallenges(g: CanvasRenderingContext2D): void {
    if (!this.mode) return;
    g.save();
    g.textAlign = 'center';
    g.shadowColor = '#000';
    g.shadowBlur = 6;
    g.font = '600 13px system-ui, sans-serif';
    for (const challenge of this.mode.challenges) {
      const best = this.mode.best(challenge);
      const medal = best && medalFor(challenge.medals, best.time);
      const { x, y } = mapPoint(challenge.points[0]!, this.size);
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fillStyle = medal ? medalColors[medal] : '#3dff8a';
      g.fill();
      g.fillStyle = '#fff';
      // 가장자리의 글자가 지도 밖으로 나가지 않게 안쪽에 쓴다.
      const textX = Math.min(this.size - 70, Math.max(70, x));
      const below = y < this.size - 40;
      g.fillText(challenge.name, textX, y + (below ? 22 : -26));
      g.fillText(best ? formatTime(best.time) : '기록 없음', textX, y + (below ? 37 : -11));
    }
    g.restore();
  }

  /** 바뀌지 않는 건물과 길은 한 번만 그려 둔다. */
  private drawCity(): void {
    const g = this.city.getContext('2d')!;
    const { size } = this;
    const scale = size / config.city.size;
    g.fillStyle = '#23272e';
    g.fillRect(0, 0, size, size);
    for (const { id, minX, minZ, maxX, maxZ } of this.scene.districts ?? []) {
      const { x, y } = mapPoint({ x: minX, z: minZ }, size);
      g.fillStyle = COLORS[id];
      g.globalAlpha = 0.22;
      g.fillRect(x, y, (maxX - minX) * scale, (maxZ - minZ) * scale);
    }
    g.globalAlpha = 1;
    const corner = mapPoint({ x: -TRIAL_HALF, z: -TRIAL_HALF }, size);
    g.fillStyle = '#3a3f47';
    g.fillRect(corner.x, corner.y, TRIAL_HALF * 2 * scale, TRIAL_HALF * 2 * scale);

    for (const shape of this.scene.shapes) {
      if (isRamp(shape)) {
        if (this.isSecret(shape)) continue;
        g.fillStyle = '#ff9a4d';
        g.beginPath();
        const [a, b] = shape.sections;
        for (const p of [a[0]!, a[1]!, b[1]!, b[0]!]) {
          const { x, y } = mapPoint(p, size);
          g.lineTo(x, y);
        }
        g.fill();
        continue;
      }
      if (shape.road || shape.look === 'hidden' || shape.look === 'mast') continue;
      const { base, size: box } = shape;
      const { x, y } = mapPoint({ x: base.x - box.x / 2, z: base.z - box.z / 2 }, size);
      // 높을수록 밝다.
      const light = Math.min(1, 0.35 + topOf(shape) / 130);
      g.fillStyle = `rgb(255 255 255 / ${Math.round(light * 60)}%)`;
      g.fillRect(x, y, box.x * scale, box.z * scale);
    }

    g.strokeStyle = '#55e07a';
    g.lineWidth = 3;
    for (const route of this.scene.routes ?? []) {
      g.beginPath();
      for (const { base } of route) {
        const { x, y } = mapPoint(base, size);
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }

  private isSecret(shape: Scene['shapes'][number]): boolean {
    return (this.scene.shortcuts ?? []).some(({ shapes }) => shapes.includes(shape));
  }

  private drawLabels(g: CanvasRenderingContext2D): void {
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.shadowColor = '#000';
    g.shadowBlur = 6;
    const label = (text: string, note: string, x: number, z: number) => {
      const at = mapPoint({ x, z }, this.size);
      g.font = '700 22px system-ui, sans-serif';
      g.fillText(text, at.x, at.y);
      g.font = '15px system-ui, sans-serif';
      g.fillText(note, at.x, at.y + 22);
    };
    for (const { id, name, minX, maxX, minZ, maxZ } of this.scene.districts ?? []) {
      const { found, total } = this.collection.countIn(id);
      label(name, `수집품 ${found}/${total}`, (minX + maxX) / 2, (minZ + maxZ) / 2);
    }
    label('시험 구역', '', 0, 0);
    g.shadowBlur = 0;
  }
}
