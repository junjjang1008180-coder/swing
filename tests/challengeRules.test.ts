import { describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { Collection } from '../src/game/collection';
import { Look } from '../src/input/look';
import { challengeNote, relativeBearing } from '../src/ui/challengeHud';
import { ChallengeMode } from '../src/game/challengeMode';
import { ChallengeRun, medalFor } from '../src/game/challengeRun';
import { GhostRecorder, ghostAt } from '../src/game/ghost';
import { recordVersion } from '../src/game/recordVersion';
import { SaveStore } from '../src/game/saveStore';
import { vec3, type Vec3 } from '../src/physics/vec3';
import type { Challenge } from '../src/world/challenges';

const course: Challenge = {
  id: 'test',
  name: '시험',
  district: 'home',
  points: [vec3(0, 10, 0), vec3(0, 10, -50), vec3(0, 10, -100), vec3(0, 10, -150)],
  medals: { gold: 10, silver: 15, bronze: 20 },
};
const other: Challenge = { ...course, id: 'other', points: [vec3(300, 10, 0), vec3(300, 10, -50)] };
const DT = 0.05;

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe('도전 진행', () => {
  const at = (z: number, x = 0) => vec3(x, 10, z);

  it('시작 지점에 닿으면 시작하고, 체크포인트를 순서대로 지나야 완주한다', () => {
    const run = new ChallengeRun([course, other]);
    expect(run.update(at(30), DT)).toBeNull();
    expect(run.update(at(3), DT)).toBe('started');
    expect(run.active).toBe(course);
    expect(run.update(at(-50), DT)).toBe('checkpoint');
    expect(run.update(at(-100), DT)).toBe('checkpoint');
    expect(run.update(at(-150), DT)).toBe('finished');
    expect(run.time).toBeCloseTo(DT * 3, 9);
    expect(run.splits).toHaveLength(3);
  });

  it('체크포인트를 건너뛰면 도착점에 닿아도 완주로 인정하지 않는다', () => {
    const run = new ChallengeRun([course]);
    run.update(at(0), DT);
    run.update(at(-50), DT);
    expect(run.update(at(-150), DT)).toBeNull();
    expect(run.state).toBe('running');
    run.update(at(-100), DT);
    expect(run.update(at(-150), DT)).toBe('finished');
  });

  it('도로에서는 체크포인트에 닿지 않고, 도전 중에는 다른 도전이 시작되지 않는다', () => {
    const run = new ChallengeRun([course, other]);
    run.update(at(0), DT);
    expect(run.update(vec3(0, 0, -50), DT)).toBeNull();
    expect(run.update(at(0, 300), DT)).toBeNull();
    expect(run.active).toBe(course);
    run.quit();
    expect(run.update(at(0, 300), DT)).toBe('started');
    expect(run.active).toBe(other);
  });

  it('다시 도전하면 움직이기 전까지 시간이 가지 않는다', () => {
    const run = new ChallengeRun([course]);
    run.update(at(0), DT);
    run.update(at(-50), DT);
    run.retry();
    for (let i = 0; i < 20; i++) expect(run.update(at(0), DT)).toBeNull();
    expect(run.time).toBe(0);
    expect(run.update(at(-0.5), DT)).toBe('started');
    expect(run.next).toBe(1);
  });

  it('기준 시간에 따라 메달을 준다', () => {
    expect([10, 10.01, 15.01, 20.01].map((time) => medalFor(course.medals, time))).toEqual([
      'gold',
      'silver',
      'bronze',
      null,
    ]);
  });
});

describe('고스트', () => {
  const record = (path: (t: number) => Vec3, seconds: number) => {
    const recorder = new GhostRecorder();
    for (let t = 0; t <= seconds + 1e-9; t += 1 / 120) {
      recorder.sample(t, { position: path(t), yaw: t, running: true });
    }
    return recorder.data!;
  };

  it('저장한 경로를 시간에 맞춰 그대로 따라간다', () => {
    const data = record((t) => vec3(20 * t, 10 + Math.sin(t), -5 * t), 4);
    for (const t of [0, 0.33, 1.27, 3.9]) {
      const pose = ghostAt(data, t)!;
      expect(pose.position.x).toBeCloseTo(20 * t, 0);
      expect(pose.position.y).toBeCloseTo(10 + Math.sin(t), 1);
      expect(pose.velocity.x).toBeCloseTo(20, 0);
    }
    expect(ghostAt(data, 5)).toBeNull();
  });

  it('부활한 순간에는 두 지점 사이를 가로지르지 않는다', () => {
    const data = record((t) => vec3(t < 1.01 ? 0 : 100, 10, 0), 2);
    for (let t = 0; t < 2; t += 0.01) expect([0, 100]).toContain(ghostAt(data, t)!.position.x);
  });

  it('방향이 한 바퀴를 넘어갈 때 반대로 돌지 않는다', () => {
    const recorder = new GhostRecorder();
    recorder.sample(0, { position: vec3(0, 0, 0), yaw: 3.1, running: true });
    recorder.sample(0.05, { position: vec3(0, 0, 0), yaw: -3.1, running: true });
    recorder.sample(0.1, { position: vec3(0, 0, 0), yaw: -3.1, running: true });
    expect(Math.abs(ghostAt(recorder.data!, 0.025)!.yaw)).toBeGreaterThan(3);
  });
});

describe('기록 버전', () => {
  it('코스나 물리 수치가 바뀌면 달라지고, 화면 설정이 바뀌면 그대로다', () => {
    const copy = structuredClone(config);
    const version = () => recordVersion(course, 'city', copy);
    const before = version();
    copy.view.fovDeg = 70;
    copy.options.thirdPerson = true;
    expect(version()).toBe(before);
    copy.player.gravity += 1;
    expect(version()).not.toBe(before);
    copy.player.gravity -= 1;
    expect(version()).toBe(before);
    expect(recordVersion({ ...course, points: course.points.slice(1) }, 'city', copy)).not.toBe(before);
    expect(recordVersion(course, 'other city', copy)).not.toBe(before);
  });
});

describe('저장', () => {
  const record = { time: 12.5, splits: [5, 12.5], ghost: [1, 2, 3, 4, 1] };

  it('새로 열어도 기록, 수집품, 설정이 남는다', () => {
    const storage = memoryStorage();
    const store = new SaveStore(() => storage);
    store.setRecord('a@1', record);
    store.addCollected('1,2,3');
    store.setOptions({ autoJump: true, thirdPerson: true });
    const again = new SaveStore(() => storage);
    expect(again.record('a@1')).toEqual(record);
    expect(again.record('a@2')).toBeNull();
    expect(again.collected).toEqual(['1,2,3']);
    expect(again.options).toEqual({ autoJump: true, thirdPerson: true });
  });

  it('저장소를 쓸 수 없거나 가득 차도 게임 중에는 기록을 기억한다', () => {
    const full = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceeded'); } };
    for (const open of [() => { throw new Error('SecurityError'); }, () => full]) {
      const store = new SaveStore(open as () => Storage);
      store.setRecord('a@1', record);
      expect(store.record('a@1')).toEqual(record);
      expect(store.failed).toBe(true);
    }
  });

  it('저장된 내용이 망가져 있으면 무시하고 새로 시작한다', () => {
    for (const text of ['{', 'null', '[]', '{"records":{"a@1":{"time":"x"}},"collected":5,"options":{"autoJump":"yes","evil":true}}']) {
      const storage = memoryStorage();
      storage.setItem('swing.save', text);
      const store = new SaveStore(() => storage);
      expect(store.record('a@1')).toBeNull();
      expect(store.collected).toEqual([]);
      expect(store.options).toEqual({});
    }
  });

  it('오래된 버전의 기록이 끝없이 쌓이지 않는다', () => {
    const storage = memoryStorage();
    const store = new SaveStore(() => storage);
    for (let i = 0; i < 100; i++) store.setRecord(`a@${i}`, record);
    expect(store.record('a@0')).toBeNull();
    expect(store.record('a@99')).toEqual(record);
    expect(Object.keys(JSON.parse(storage.getItem('swing.save')!).records).length).toBeLessThanOrEqual(40);
  });
});

describe('도전과 기록 연결', () => {
  let version = 'v1';
  const play = (mode: ChallengeMode, speed: number) => {
    const last = course.points.at(-1)!.z;
    let result = null;
    for (let z = 0; z >= last - 1; z -= speed * DT) {
      result = mode.update({ position: vec3(0, 10, z), yaw: 0, running: true }, DT) ?? result;
      if (result === 'finished') break;
    }
    return result;
  };

  it('더 빠를 때만 최고 기록과 고스트를 바꾸고, 다음 도전에서 고스트가 달린다', () => {
    const store = new SaveStore(memoryStorage);
    const mode = new ChallengeMode([course], store, ({ id }) => `${id}@${version}`);
    expect(play(mode, 15)).toBe('finished');
    const first = mode.best(course)!;
    expect(mode.result).toMatchObject({ isBest: true, medal: 'gold' });
    mode.retry();
    play(mode, 10);
    expect(mode.result!.isBest).toBe(false);
    expect(mode.best(course)).toEqual(first);
    mode.retry();
    mode.update({ position: vec3(0, 10, -1), yaw: 0, running: true }, DT);
    for (let i = 0; i < 40; i++) mode.update({ position: vec3(0, 10, -1), yaw: 0, running: true }, DT);
    expect(mode.ghostPose()!.position.z).toBeLessThan(-25);
  });

  it('물리 수치가 바뀌면 이전 기록과 섞이지 않고, 되돌리면 다시 보인다', () => {
    const mode = new ChallengeMode([course], new SaveStore(memoryStorage), ({ id }) => `${id}@${version}`);
    play(mode, 15);
    expect(mode.best(course)).not.toBeNull();
    version = 'v2';
    expect(mode.best(course)).toBeNull();
    version = 'v1';
    expect(mode.best(course)).not.toBeNull();
  });
});

describe('저장한 수집품과 도전 중의 변화', () => {
  it('저장된 수집품은 이미 얻은 것으로 시작하고, 새로 얻으면 저장할 이름을 알려준다', () => {
    const items = [vec3(0, 1, 0), vec3(50, 1, 0)];
    const first = new Collection(items);
    const index = first.update(vec3(0, 0, 0))!;
    const again = new Collection(items, [first.keyOf(index), '없는 것']);
    expect(again.has(0)).toBe(true);
    expect(again.count).toBe(1);
    expect(again.update(vec3(0, 0, 0))).toBeNull();
  });

  it('도전을 그만두면 고스트와 결과가 사라지고 기록되지 않는다', () => {
    const mode = new ChallengeMode([course], new SaveStore(memoryStorage), ({ id }) => id);
    mode.update({ position: vec3(0, 10, 0), yaw: 0, running: true }, DT);
    mode.quit();
    for (const z of [-50, -100, -150]) mode.update({ position: vec3(0, 10, z), yaw: 0, running: true }, DT);
    expect(mode.best(course)).toBeNull();
    expect(mode.ghostPose()).toBeNull();
  });
});

describe('도전 화면', () => {
  it('다음 지점이 시선의 어느 쪽인지 시계 방향 각도로 알려준다', () => {
    const at = vec3(0, 0, 0);
    expect(relativeBearing(at, 0, vec3(0, 0, -10))).toBeCloseTo(0, 6);
    expect(relativeBearing(at, 0, vec3(10, 0, 0))).toBeCloseTo(Math.PI / 2, 6);
    expect(relativeBearing(at, Math.PI / 2, vec3(-10, 0, 0))).toBeCloseTo(0, 6);
  });

  it('완주하면 메달과 이전 기록과의 차이를 보여준다', () => {
    const result = { time: 9.5, medal: 'gold', isBest: true, previous: 10 } as const;
    expect(challengeNote(result)).toBe('금메달 · 최고 기록! (-0.50초)');
    expect(challengeNote({ ...result, medal: null, isBest: false, time: 11 })).toBe('메달 없음 · 최고 0:10.00 (+1.00초)');
    expect(challengeNote({ ...result, previous: null })).toBe('금메달 · 첫 기록!');
  });

  it('다시 도전하면 다음 지점을 바라본다', () => {
    const look = new Look(0.002, 89);
    look.move(100, 100);
    look.face(vec3(0, 0, 0), vec3(10, 0, 0));
    expect(relativeBearing(vec3(0, 0, 0), look.yaw, vec3(10, 0, 0))).toBeCloseTo(0, 6);
    expect(look.pitch).toBe(0);
  });
});
