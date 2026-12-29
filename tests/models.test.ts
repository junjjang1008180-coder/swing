import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import doc from '../docs/MODELS.md?raw';
import { config } from '../src/config';
import { fingerprint } from '../src/game/recordVersion';
import { vec3 } from '../src/physics/vec3';
import { loadModel, loadModels } from '../src/render/modelLibrary';
import { placeModel } from '../src/render/modelPlacement';
import { modelRow } from './modelRow';
import { buildingKinds, kindsIn, matchKind, type BuildingKind } from '../src/world/buildingKinds';
import { city } from '../src/world/city';
import { flatPractice } from '../src/world/flatPractice';
import { isRamp, type BoxShape } from '../src/world/shapes';
import { trialZone } from '../src/world/trialZone';
import { makeGlb, type GlbBox } from './makeGlb';

const boxes = city.shapes.filter((s): s is BoxShape => !isRamp(s) && !s.road);
const trial = new Set<unknown>(trialZone.shapes);
const kind = (name: string) => buildingKinds.find((k) => k.name === name)!;
const respond = (body: BodyInit | null, init: ResponseInit = {}) =>
  vi.fn(async (_url: string) => new Response(body, init));
const glb = (list: GlbBox[]) => respond(makeGlb(list));
afterEach(() => vi.restoreAllMocks());

describe('건물 종류', () => {
  it('20개 이하이고, 파일 이름으로 쓸 수 있으며 겹치지 않는다', () => {
    expect(buildingKinds.length).toBeLessThanOrEqual(20);
    expect(new Set(buildingKinds.map(({ name }) => name)).size).toBe(buildingKinds.length);
    for (const { name } of buildingKinds) expect(name).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('네 구역의 모든 건물에 종류가 있고, 모든 종류가 도시에 쓰인다', () => {
    const used = new Set<BuildingKind>();
    for (const box of boxes) {
      // 가운데 시험 구역은 크기가 제각각이라 창문 무늬만 그린다.
      if (trial.has(box)) continue;
      const match = matchKind(box);
      if (match) used.add(match.kind);
      else if (box.look && box.look !== 'podium' && box.look !== 'hidden') throw new Error(JSON.stringify(box));
      else if (box.look === 'podium' && box.size.x === 30 && box.size.z === 30) throw new Error(JSON.stringify(box));
    }
    expect(used.size).toBe(buildingKinds.length);
  });

  it('모델이 가로로 5%, 세로로 20% 넘게 늘어나지 않는다', () => {
    for (const box of boxes) {
      const match = matchKind(box);
      if (!match) continue;
      const { size } = match.kind;
      const [w, d] = match.turned ? [box.size.z, box.size.x] : [box.size.x, box.size.z];
      for (const ratio of [w / size.x, d / size.z]) expect(Math.abs(ratio - 1)).toBeLessThan(0.05);
      expect(Math.abs(box.size.y / size.y - 1)).toBeLessThan(0.2);
    }
  });

  it('도로와 벽 경사면을 뺀 도시의 충돌 모양이 뜻하지 않게 바뀌지 않는다', () => {
    const added = new Set<unknown>(city.wallRails!.flatMap(({ shapes }) => shapes));
    const buildings = city.shapes.filter((s) => !added.has(s) && (isRamp(s) || !s.road));
    expect(fingerprint(buildings.map((shape) => ({ ...shape, look: undefined })))).toBe('1olij2i');
  });

  it('docs/MODELS.md의 표가 코드와 같다', () => {
    for (const item of buildingKinds) expect(doc).toContain(modelRow(item));
  });
});

describe('모델 놓기', () => {
  it('늘이고 돌려도 모델의 바깥 크기가 충돌 모양과 정확히 같다', () => {
    let turnedCount = 0;
    for (const box of boxes) {
      const match = matchKind(box);
      if (!match) continue;
      if (match.turned) turnedCount++;
      const { size } = match.kind;
      const bounds = new THREE.Box3(
        new THREE.Vector3(-size.x / 2, 0, -size.z / 2),
        new THREE.Vector3(size.x / 2, size.y, size.z / 2),
      ).applyMatrix4(placeModel(box, match, new THREE.Matrix4()));
      const { base, size: s } = box;
      const want = [base.x - s.x / 2, base.y, base.z - s.z / 2, base.x + s.x / 2, base.y + s.y, base.z + s.z / 2];
      [...bounds.min.toArray(), ...bounds.max.toArray()].forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 4));
    }
    expect(turnedCount).toBeGreaterThan(0);
  });
});

describe('모델 불러오기', () => {
  const home = kind('home-mid');
  const body = { name: 'body', size: home.size };

  it('크기가 맞는 GLB는 경고 없이 불러온다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const model = (await loadModel(home, glb([body])))!;
    const bounds = new THREE.Box3();
    for (const { geometry } of model) bounds.union(new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute));
    expect(bounds.max.y).toBeCloseTo(home.size.y, 4);
    expect(bounds.max.x).toBeCloseTo(home.size.x / 2, 4);
    expect(warn).not.toHaveBeenCalled();
  });

  it('5%보다 크게 다르면 이름과 차이를 경고하지만 모델은 보여준다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const scaled = (y: number) => ({ ...body, size: { ...home.size, y: home.size.y * y } });
    await loadModel(home, glb([scaled(1.04)]));
    expect(warn).not.toHaveBeenCalled();
    expect(await loadModel(home, glb([scaled(1.07)]))).not.toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toMatch(/home-mid.*높이/);
  });

  it('원점이 바닥 한가운데가 아니면 경고한다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await loadModel(home, glb([{ ...body, at: vec3(0, -home.size.y / 2, 0) }]));
    expect(warn.mock.calls[0]![0]).toMatch(/원점/);
  });

  it('이름이 deco로 시작하는 옥상 장식은 크기 검사에서 뺀다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const tank = { name: 'deco_tank', size: vec3(2, 3, 2), at: vec3(4, home.size.y, 4) };
    expect(await loadModel(home, glb([body, tank]))).toHaveLength(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('파일이 없으면 조용히, 망가졌으면 알리고 회색 도형을 쓴다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await loadModel(home, respond(null, { status: 404 }))).toBeNull();
    expect(await loadModel(home, respond('<!doctype html>', { headers: { 'content-type': 'text/html' } }))).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    const broken = new Uint8Array(makeGlb([body])).slice(0, 200);
    for (const bad of [respond('not a model'), respond(broken), glb([]), vi.fn(async () => { throw new TypeError('network'); })]) {
      warn.mockClear();
      expect(await loadModel(home, bad)).toBeNull();
      expect(warn).toHaveBeenCalledOnce();
    }
  });

  it('하나가 실패해도 나머지는 불러온다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('/models/home-mid.glb') ? new Response(makeGlb([body])) : new Response('x', { status: url.includes('office') ? 404 : 200 }),
    );
    expect([...(await loadModels({ fetcher })).keys()]).toEqual([home]);
  });

  it('실패한 파일까지 세어 진행률이 0에서 끝까지 하나씩 올라간다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const kinds = buildingKinds.slice(0, 4);
    const fetcher = vi.fn(async (url: string) => new Response('x', { status: url.includes('low') ? 404 : 200 }));
    const seen: string[] = [];
    await loadModels({ kinds, fetcher, onProgress: (done, total) => seen.push(`${done}/${total}`) });
    expect(seen).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4']);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('장면에 나오는 종류만 고른다', () => {
    expect(kindsIn(city.shapes)).toHaveLength(buildingKinds.length);
    expect(kindsIn(flatPractice.shapes)).toEqual([]);
  });
});

it('해는 낮게 떠 있다', () => {
  expect(config.sky.sunElevationDeg).toBeGreaterThan(5);
  expect(config.sky.sunElevationDeg).toBeLessThan(35);
});
