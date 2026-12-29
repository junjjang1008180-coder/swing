import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { buildingKinds } from '../src/world/buildingKinds';

/** 게임이 불러오는 압축한 GLB와, 블렌더에서 내보낸 원본. 값은 base64로 담은 파일 내용이다. */
const files = import.meta.glob<string>('../public/models/*.glb', { query: '?inline', import: 'default', eager: true });
const sources = import.meta.glob<string>('../assets/models/*.glb', { query: '?inline', import: 'default', eager: true });
await MeshoptDecoder.ready;

interface Packed {
  byteOffset: number;
  byteLength: number;
  byteStride: number;
  count: number;
  mode: string;
}

interface Gltf {
  asset: { extras?: { source?: string } };
  nodes: { name: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; min?: number[]; max?: number[] }[];
  materials?: unknown[];
  images?: { bufferView: number; mimeType: string }[];
  bufferViews: { byteOffset?: number; byteLength: number; extensions?: { EXT_meshopt_compression?: Packed } }[];
  extensionsRequired?: string[];
}

const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.split(',')[1]!), (c) => c.charCodeAt(0));

function read(dataUrl: string): { json: Gltf; binary: Uint8Array } {
  const bytes = bytesOf(dataUrl);
  const length = new DataView(bytes.buffer).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as Gltf;
  return { json, binary: bytes.subarray(28 + length) };
}

/** Meshopt로 압축한 값을 풀어 읽는다. */
function decode({ json, binary }: ReturnType<typeof read>, accessor: number): DataView {
  const packed = json.bufferViews[json.accessors[accessor]!.bufferView]!.extensions!.EXT_meshopt_compression!;
  const { byteOffset, byteLength, count, byteStride, mode } = packed;
  const target = new Uint8Array(count * byteStride);
  MeshoptDecoder.decodeGltfBuffer(target, count, byteStride, binary.subarray(byteOffset, byteOffset + byteLength), mode);
  return new DataView(target.buffer);
}

/** 물체의 삼각형마다 세 꼭짓점의 좌표 */
function triangles(file: ReturnType<typeof read>, mesh: number): number[][][] {
  return file.json.meshes[mesh]!.primitives.flatMap(({ attributes, indices }) => {
    const points = decode(file, attributes.POSITION!);
    const order = decode(file, indices!);
    const { count, componentType } = file.json.accessors[indices!]!;
    const corner = (i: number) => {
      const at = componentType === 5125 ? order.getUint32(i * 4, true) : order.getUint16(i * 2, true);
      return [0, 4, 8].map((offset) => points.getFloat32(at * 12 + offset, true));
    };
    return Array.from({ length: count / 3 }, (_, i) => [0, 1, 2].map((k) => corner(i * 3 + k)));
  });
}

describe.each(Object.entries(files))('%s', (path, dataUrl) => {
  const file = read(dataUrl);
  const { json, binary } = file;
  const name = path.split('/').at(-1)!.replace('.glb', '');
  const kind = buildingKinds.find((item) => item.name === name);
  const primitives = json.meshes.flatMap((mesh) => mesh.primitives);

  it('이름이 표에 있고, 본체의 크기와 원점이 표와 같다', () => {
    expect(kind).toBeDefined();
    const { size } = kind!;
    const bodies = json.nodes.filter((node) => node.mesh !== undefined && !/^deco/i.test(node.name));
    const bounds = bodies.flatMap((node) =>
      json.meshes[node.mesh!]!.primitives.map((p) => json.accessors[p.attributes.POSITION!]!),
    );
    const min = [0, 1, 2].map((axis) => Math.min(...bounds.map((b) => b.min![axis]!)));
    const max = [0, 1, 2].map((axis) => Math.max(...bounds.map((b) => b.max![axis]!)));
    const want = { min: [-size.x / 2, 0, -size.z / 2], max: [size.x / 2, size.y, size.z / 2] };
    for (const axis of [0, 1, 2]) {
      expect(min[axis]).toBeCloseTo(want.min[axis]!, 2);
      expect(max[axis]).toBeCloseTo(want.max[axis]!, 2);
    }
  });

  it('밟는 윗면이 표의 높이에 빈틈도 겹침도 없이 깔려 있다', () => {
    const { size } = kind!;
    const bodies = json.nodes.filter((node) => node.mesh !== undefined && !/^deco/i.test(node.name));
    // 위를 보는 삼각형의 넓이. 겹치면 깜빡이고, 비면 뚫려 보인다.
    const area = bodies
      .flatMap((node) => triangles(file, node.mesh!))
      .filter((corners) => corners.every((corner) => Math.abs(corner[1]! - size.y) < 0.001))
      .reduce((sum, [a, b, c]) => {
        const up = (b![2]! - a![2]!) * (c![0]! - a![0]!) - (b![0]! - a![0]!) * (c![2]! - a![2]!);
        return sum + Math.max(0, up / 2);
      }, 0);
    expect(area / (size.x * size.z)).toBeCloseTo(1, 3);
  });

  it('위치, 회전, 크기 변환이 적용되어 있고 Meshopt와 KTX2로 압축되어 있다', () => {
    for (const node of json.nodes) {
      expect(node.matrix).toBeUndefined();
      expect(node.translation ?? [0, 0, 0]).toEqual([0, 0, 0]);
      expect(node.rotation ?? [0, 0, 0, 1]).toEqual([0, 0, 0, 1]);
      expect(node.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
    }
    expect([...json.extensionsRequired!].sort()).toEqual(['EXT_meshopt_compression', 'KHR_texture_basisu']);
  });

  it('삼각형 5,000개, 재질 2개, 텍스처 1024px을 넘지 않는다', () => {
    const triangles = primitives.reduce(
      (sum, p) => sum + json.accessors[p.indices ?? p.attributes.POSITION!]!.count / 3,
      0,
    );
    expect(triangles).toBeLessThanOrEqual(5000);
    expect(json.materials?.length ?? 0).toBeLessThanOrEqual(2);
    for (const { bufferView, mimeType } of json.images!) {
      expect(mimeType).toBe('image/ktx2');
      const { byteOffset = 0 } = json.bufferViews[bufferView]!;
      const header = new DataView(binary.buffer, binary.byteOffset + byteOffset);
      expect(header.getUint32(1)).toBe(0x4b545820); // "KTX "
      const [width, height, levels] = [20, 24, 40].map((at) => header.getUint32(at, true)) as [number, number, number];
      expect(Math.max(width, height)).toBeLessThanOrEqual(1024);
      // 멀리서 어른거리지 않게 작은 그림까지 모두 담는다.
      expect(levels).toBe(Math.log2(Math.max(width, height)) + 1);
    }
  });

  it('assets/models/의 원본으로 만든 최신 파일이다', async () => {
    const source = bytesOf(sources[path.replace('public', 'assets')]!);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', source));
    const text = [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(json.asset.extras?.source, 'npm run models를 다시 실행하세요').toBe(text);
    const count = (gltf: Gltf) => gltf.accessors.reduce((sum, item) => sum + item.count, 0);
    expect(count(json)).toBeLessThanOrEqual(count(read(sources[path.replace('public', 'assets')]!).json));
  });
});

it('원본마다 압축한 파일이 있다', () => {
  const names = (list: object) => Object.keys(list).map((path) => path.split('/').at(-1));
  expect(names(files).length).toBeGreaterThan(0);
  expect(names(files)).toEqual(names(sources));
});
