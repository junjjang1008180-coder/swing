import type { Vec3 } from '../src/physics/vec3';

export interface GlbBox {
  name: string;
  size: Vec3;
  /** 바닥 한가운데의 위치 */
  at?: Vec3;
  color?: [number, number, number];
}

/** 상자 몇 개로 이루어진 진짜 GLB 파일을 만든다. */
export function makeGlb(boxes: readonly GlbBox[]): ArrayBuffer {
  // 단위 상자: 면마다 꼭짓점 4개. 원점은 바닥 한가운데다.
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [1, -1]) {
      const first = positions.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const p = [0, 0, 0];
        p[axis] = side;
        p[(axis + 1) % 3] = u * side;
        p[(axis + 2) % 3] = v;
        positions.push(p[0]! / 2, p[1]! / 2 + 0.5, p[2]! / 2);
        normals.push(...[0, 1, 2].map((i) => (i === axis ? side : 0)));
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  const binary = new Uint8Array(24 * 12 * 2 + 36 * 2);
  binary.set(new Uint8Array(new Float32Array([...positions, ...normals]).buffer), 0);
  binary.set(new Uint8Array(new Uint16Array(indices).buffer), 24 * 12 * 2);

  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: boxes.map((_, i) => i) }],
    nodes: boxes.map(({ name, size, at = { x: 0, y: 0, z: 0 } }, i) => ({
      name,
      mesh: i,
      scale: [size.x, size.y, size.z],
      translation: [at.x, at.y, at.z],
    })),
    meshes: boxes.map((_, i) => ({
      primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: i }],
    })),
    materials: boxes.map(({ color = [0.6, 0.2, 0.15] }) => ({
      pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0 },
    })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 288 },
      { buffer: 0, byteOffset: 288, byteLength: 288 },
      { buffer: 0, byteOffset: 576, byteLength: 72 },
    ],
    buffers: [{ byteLength: binary.length }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + padded + 8 + binary.length).fill(0x20);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, padded, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  out.set(text, 20);
  view.setUint32(20 + padded, binary.length, true);
  view.setUint32(24 + padded, 0x004e4942, true);
  out.set(binary, 28 + padded);
  return out.buffer;
}
