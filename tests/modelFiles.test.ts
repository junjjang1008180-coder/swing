import { describe, expect, it } from 'vitest';
import { buildingKinds } from '../src/world/buildingKinds';

/** public/models/에 있는 모든 GLB. 값은 base64로 담은 파일 내용이다. */
const files = import.meta.glob<string>('../public/models/*.glb', {
  query: '?inline',
  import: 'default',
  eager: true,
});

interface Gltf {
  nodes: { name: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; min?: number[]; max?: number[] }[];
  materials?: unknown[];
  images?: { bufferView: number; mimeType: string }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  extensionsRequired?: string[];
}

function read(dataUrl: string): { json: Gltf; binary: Uint8Array } {
  const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]!), (c) => c.charCodeAt(0));
  const length = new DataView(bytes.buffer).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as Gltf;
  return { json, binary: bytes.subarray(28 + length) };
}

/** 물체의 삼각형마다 세 꼭짓점의 좌표 */
function triangles({ json, binary }: ReturnType<typeof read>, mesh: number): number[][][] {
  const view = (index: number) => {
    const { bufferView, byteOffset = 0 } = json.accessors[index]!;
    const start = (json.bufferViews[bufferView]!.byteOffset ?? 0) + byteOffset;
    return new DataView(binary.buffer, binary.byteOffset + start);
  };
  return json.meshes[mesh]!.primitives.flatMap(({ attributes, indices }) => {
    const points = view(attributes.POSITION!);
    const order = view(indices!);
    const { count, componentType } = json.accessors[indices!]!;
    const wide = componentType === 5125;
    const corner = (i: number) => {
      const at = wide ? order.getUint32(i * 4, true) : order.getUint16(i * 2, true);
      return [0, 4, 8].map((offset) => points.getFloat32(at * 12 + offset, true));
    };
    return Array.from({ length: count / 3 }, (_, i) => [0, 1, 2].map((k) => corner(i * 3 + k)));
  });
}

/** PNG나 JPEG의 너비와 높이 */
function imageSize(data: Uint8Array): [number, number] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0) === 0x89504e47) return [view.getUint32(16), view.getUint32(20)];
  for (let at = 2; at < data.length; at += 2 + view.getUint16(at + 2)) {
    const marker = data[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xc3) return [view.getUint16(at + 7), view.getUint16(at + 5)];
  }
  throw new Error('이미지 크기를 읽을 수 없습니다');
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

  it('위치, 회전, 크기 변환이 적용되어 있고 압축 확장을 쓰지 않는다', () => {
    for (const node of json.nodes) {
      expect(node.matrix).toBeUndefined();
      expect(node.translation ?? [0, 0, 0]).toEqual([0, 0, 0]);
      expect(node.rotation ?? [0, 0, 0, 1]).toEqual([0, 0, 0, 1]);
      expect(node.scale ?? [1, 1, 1]).toEqual([1, 1, 1]);
    }
    expect(json.extensionsRequired ?? []).toEqual([]);
  });

  it('삼각형 5,000개, 재질 2개, 텍스처 1024px을 넘지 않는다', () => {
    const triangles = primitives.reduce(
      (sum, p) => sum + json.accessors[p.indices ?? p.attributes.POSITION!]!.count / 3,
      0,
    );
    expect(triangles).toBeLessThanOrEqual(5000);
    expect(json.materials?.length ?? 0).toBeLessThanOrEqual(2);
    for (const { bufferView } of json.images ?? []) {
      const { byteOffset = 0, byteLength } = json.bufferViews[bufferView]!;
      const size = imageSize(binary.subarray(byteOffset, byteOffset + byteLength));
      expect(Math.max(...size)).toBeLessThanOrEqual(1024);
    }
  });
});

it('모델 파일을 찾았다', () => {
  expect(Object.keys(files).length).toBeGreaterThan(0);
});
