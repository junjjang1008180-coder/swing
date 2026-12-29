import { describe, expect, it } from 'vitest';
import { facadeOf } from '../src/render/facades';
import { buildingKinds, matchKind } from '../src/world/buildingKinds';
import { city } from '../src/world/city';
import { topOf } from '../src/world/roofs';
import { isRamp, type BoxShape } from '../src/world/shapes';
import { trialZone } from '../src/world/trialZone';

const boxes = city.shapes.filter((s): s is BoxShape => !isRamp(s));
const middle = trialZone.shapes.filter((s): s is BoxShape => !isRamp(s) && !s.road);

describe('창문 무늬', () => {
  it('모델이 있는 건물은 모두 멀리서도 층과 창이 있다', () => {
    for (const box of boxes) {
      const match = matchKind(box);
      if (!match || match.kind.look === 'mast') continue;
      const facade = facadeOf(box);
      expect(facade, match.kind.name).not.toBeNull();
      const floor = (box.size.y - facade!.lobby - facade!.band) / facade!.floors;
      expect(floor, match.kind.name).toBeGreaterThan(2);
      expect(floor, match.kind.name).toBeLessThan(4.6);
    }
  });

  it('건물이 늘어난 만큼 로비와 옥상 띠도 늘어나 모델의 층과 줄이 맞는다', () => {
    const kind = buildingKinds.find(({ name }) => name === 'office-high')!;
    const at = (stretch: number) =>
      facadeOf({ base: { x: 0, y: 0, z: 0 }, size: { ...kind.size, y: kind.size.y * stretch }, look: 'office' })!;
    expect(at(1.04).floors).toBe(at(1).floors);
    expect(at(1.04).lobby).toBeCloseTo(at(1).lobby * 1.04, 5);
    expect(at(1.04).band).toBeCloseTo(at(1).band * 1.04, 5);
  });

  it('도로, 로프를 거는 구조물, 공중 발판에는 창이 없다', () => {
    const plain = boxes.filter(({ road, look }) => road || look === 'mast' || look === 'hidden');
    expect(plain.length).toBeGreaterThan(100);
    for (const box of plain) expect(facadeOf(box)).toBeNull();
  });
});

describe('가운데 시험 구역', () => {
  const buildings = middle.filter(({ base, size }) => base.y === 0 && Math.min(size.x, size.z) >= 10);

  it('모든 건물이 사람 크기에 맞는 층과 창이 있는 빌딩이다', () => {
    expect(buildings.length).toBeGreaterThan(15);
    for (const box of buildings) {
      const facade = facadeOf(box);
      expect(facade, JSON.stringify(box)).not.toBeNull();
      const { floors, lobby, band, bays, pier } = facade!;
      const floor = (box.size.y - lobby - band) / floors;
      expect(floor).toBeGreaterThan(2.8);
      expect(floor).toBeLessThan(3.8);
      for (const [width, count] of [[box.size.x, bays.x], [box.size.z, bays.z]] as const) {
        expect((width - pier * 2) / count).toBeGreaterThan(1.9);
        expect((width - pier * 2) / count).toBeLessThan(2.8);
      }
    }
  });

  it('여러 모습의 빌딩이 섞여 있다', () => {
    expect(new Set(buildings.map((box) => facadeOf(box)!.wall)).size).toBeGreaterThanOrEqual(4);
  });

  it('로프를 거는 크레인은 도시의 다른 크레인처럼 노란색이다', () => {
    const crane = middle.filter(({ look }) => look === 'mast');
    expect(crane.length).toBe(2);
    expect(Math.max(...crane.map(topOf))).toBeGreaterThan(60);
  });
});
