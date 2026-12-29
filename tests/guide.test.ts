import { describe, expect, it } from 'vitest';
import { Collection } from '../src/game/collection';
import { Tutorial, type TutorialState } from '../src/game/tutorial';
import { vec3 } from '../src/physics/vec3';

const idle: TutorialState = {
  speed: 0,
  jumped: false,
  doubleJumped: false,
  bhopped: false,
  roped: false,
  reeling: false,
  wallRunning: false,
  surfing: false,
  mapOpened: false,
  district: 'home',
};

describe('기술 안내', () => {
  it('주택가에서 달리기, 점프, 더블점프, 버니합, 지도를 차례로 알려 주고 해내면 넘어간다', () => {
    const tutorial = new Tutorial();
    const shown = [tutorial.update(idle, 0.1)];
    for (const done of [{ speed: 11 }, { jumped: true }, { doubleJumped: true }, { bhopped: true }, { mapOpened: true }]) {
      shown.push(tutorial.update({ ...idle, ...done }, 0.1));
    }
    expect(shown[0]).toContain('WASD');
    expect(shown[1]).toContain('Space');
    expect(shown[2]).toContain('더블점프');
    expect(shown[3]).toContain('착지');
    expect(shown[4]).toContain('M');
    expect(shown[5]).toBeNull();
  });

  it('처음 들어간 구역에 필요한 기술을 먼저 알려 준다', () => {
    const tutorial = new Tutorial();
    expect(tutorial.update({ ...idle, district: 'office' }, 0.1)).toContain('마우스');
    expect(tutorial.update({ ...idle, district: 'site' }, 0.1)).toContain('경사');
    expect(tutorial.update({ ...idle, district: 'tower' }, 0.1)).toContain('벽');
  });

  it('이미 해낸 기술은 안내하지 않는다', () => {
    const tutorial = new Tutorial();
    tutorial.update({ ...idle, roped: true, reeling: true, surfing: true }, 0.1);
    expect(tutorial.update({ ...idle, district: 'office' }, 0.1)).toBeNull();
  });

  it('오래 떠 있던 안내는 스스로 사라진다', () => {
    const tutorial = new Tutorial();
    const first = tutorial.update(idle, 0.1);
    for (let i = 0; i < 300; i++) tutorial.update(idle, 0.1);
    expect(tutorial.update(idle, 0.1)).not.toBe(first);
  });
});

describe('수집품', () => {
  const items = [vec3(0, 11, 0), vec3(-300, 11, 200), vec3(300, 31, 200)];

  it('가까이 지나가면 한 번만 얻고 구역별로 센다', () => {
    const collection = new Collection(items);
    expect(collection.update(vec3(20, 10, 0))).toBeNull();
    expect(collection.update(vec3(-299, 10, 200))).toBe(1);
    expect(collection.update(vec3(-299, 10, 200))).toBeNull();
    expect(collection.has(1)).toBe(true);
    expect(collection.count).toBe(1);
    expect(collection.countIn('home')).toEqual({ found: 1, total: 1 });
    expect(collection.countIn('office')).toEqual({ found: 0, total: 1 });
  });
});
