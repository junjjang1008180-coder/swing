import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { LaserBeam } from '../src/render/laserBeam';
import { vec3 } from '../src/physics/vec3';

const { speed, fadeTime, flashTime } = config.laser;
const rope = () => ({ anchor: vec3(0, 40, 0) });
const DISTANCE = 40;
const DT = 0.01;

describe('레이저', () => {
  it('걸린 순간 손에서 뻗어 나가 거리에 맞는 시간 뒤에 꽂히고, 그때 번쩍인다', () => {
    const beam = new LaserBeam();
    const hooked = rope();
    beam.update(hooked, DISTANCE, DT);
    expect(beam.anchor).toEqual(hooked.anchor);
    expect(beam.head).toBeGreaterThan(0);
    expect(beam.head).toBeLessThan(1);
    expect(beam.tail).toBe(0);
    expect(beam.flash).toBe(0);
    let time = DT;
    while (beam.head < 1) {
      beam.update(hooked, DISTANCE, DT);
      time += DT;
    }
    expect(time).toBeCloseTo(DISTANCE / speed, 1);
    expect(beam.flash).toBeGreaterThan(0.5);
    for (let t = 0; t <= flashTime; t += DT) beam.update(hooked, DISTANCE, DT);
    expect(beam.flash).toBe(0);
    expect(beam.head).toBe(1);
    expect(beam.strength).toBe(1);
  });

  it('놓으면 손 쪽부터 빠져나가며 흐려지고 사라진다', () => {
    const beam = new LaserBeam();
    const hooked = rope();
    for (let i = 0; i < 50; i++) beam.update(hooked, DISTANCE, DT);
    beam.update(null, DISTANCE, DT);
    expect(beam.anchor).toEqual(hooked.anchor);
    expect(beam.tail).toBeGreaterThan(0);
    expect(beam.strength).toBeLessThan(1);
    for (let t = 0; t <= fadeTime; t += DT) beam.update(null, DISTANCE, DT);
    expect(beam.anchor).toBeNull();
  });

  it('곧바로 다른 곳에 걸면 새로 뻗어 나간다', () => {
    const beam = new LaserBeam();
    for (let i = 0; i < 50; i++) beam.update(rope(), DISTANCE, 0);
    const first = rope();
    for (let i = 0; i < 50; i++) beam.update(first, DISTANCE, DT);
    beam.update({ anchor: vec3(9, 9, 9) }, DISTANCE, DT);
    expect(beam.anchor).toEqual(vec3(9, 9, 9));
    expect(beam.head).toBeLessThan(1);
  });

  it('멈춘 동안에는 그대로 있다', () => {
    const beam = new LaserBeam();
    const hooked = rope();
    beam.update(hooked, DISTANCE, DT);
    const { head } = beam;
    beam.update(hooked, DISTANCE, 0);
    expect(beam.head).toBe(head);
  });
});
