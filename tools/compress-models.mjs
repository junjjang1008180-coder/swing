/**
 * assets/models/의 GLB를 압축해 public/models/에 넣는다.
 *   npm run models            원본이 바뀐 것만
 *   npm run models home-mid   이름을 적은 것은 바뀌지 않았어도 다시
 * 텍스처는 KTX2(ETC1S), 도형은 Meshopt로 압축한다. 꼭짓점의 값은 그대로여서 밟는 높이가 달라지지 않는다.
 * basisu가 필요하다: brew install basis_universal
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { MeshoptEncoder } from 'meshoptimizer/encoder';

const run = promisify(execFile);
const SOURCE = new URL('../assets/models/', import.meta.url).pathname;
const TARGET = new URL('../public/models/', import.meta.url).pathname;
/** 한꺼번에 압축하는 모델 수 */
const PARALLEL = 4;
const MESHOPT = 'EXT_meshopt_compression';
const BASISU = 'KHR_texture_basisu';
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const FLOAT = 5126;
const UINT16 = 5123;
const UINT32 = 5125;

function readGlb(file) {
  const length = file.readUInt32LE(12);
  return { json: JSON.parse(file.toString('utf8', 20, 20 + length)), binary: file.subarray(28 + length) };
}

function writeGlb(json, chunks) {
  const pad = (data, fill) => Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json)), ' ');
  const binary = pad(Buffer.concat(chunks), 0);
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 28 + text.length + binary.length, text.length, 0x4e4f534a].forEach((n, i) => head.writeUInt32LE(n, i * 4));
  const middle = Buffer.alloc(8);
  middle.writeUInt32LE(binary.length, 0);
  middle.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, middle, binary]);
}

async function toKtx2(image, folder, index) {
  const input = join(folder, `${index}.${image.mimeType === 'image/png' ? 'png' : 'jpg'}`);
  const output = join(folder, `${index}.ktx2`);
  await writeFile(input, image.data);
  await run('basisu', ['-etc1s', '-quality', '100', '-effort', '6', '-mipmap', input, '-output_file', output]);
  return readFile(output);
}

/** 바이트 묶음을 이어 붙이고, 그 자리를 가리키는 bufferView를 만든다. */
class Packer {
  chunks = [];
  views = [];
  size = 0;
  /** 압축을 풀었을 때의 크기. glTF가 요구하는 대체 버퍼의 길이다. */
  unpacked = 0;

  append(data) {
    const offset = this.size;
    const padding = (4 - (data.length % 4)) % 4;
    this.chunks.push(Buffer.from(data), Buffer.alloc(padding));
    this.size += data.length + padding;
    return offset;
  }

  plain(data) {
    return this.views.push({ buffer: 0, byteOffset: this.append(data), byteLength: data.length }) - 1;
  }

  packed(data, count, byteStride, mode, target) {
    const encoded = MeshoptEncoder.encodeGltfBuffer(data, count, byteStride, mode);
    const view = {
      buffer: 1,
      byteOffset: this.unpacked,
      byteLength: data.length,
      ...(mode === 'ATTRIBUTES' ? { byteStride } : {}),
      target,
      extensions: {
        [MESHOPT]: { buffer: 0, byteOffset: this.append(encoded), byteLength: encoded.length, byteStride, count, mode },
      },
    };
    this.unpacked += Math.ceil(data.length / 4) * 4;
    return this.views.push(view) - 1;
  }
}

const hashOf = (file) => createHash('sha256').update(file).digest('hex');

async function isCurrent(name) {
  try {
    const { json } = readGlb(await readFile(join(TARGET, name)));
    return json.asset.extras?.source === hashOf(await readFile(join(SOURCE, name)));
  } catch {
    return false;
  }
}

async function compress(name, folder) {
  const file = await readFile(join(SOURCE, name));
  const { json, binary } = readGlb(file);
  const bytes = ({ byteOffset = 0, byteLength }) => binary.subarray(byteOffset, byteOffset + byteLength);
  const packer = new Packer();
  const accessors = [];

  const values = (index) => {
    const accessor = json.accessors[index];
    const view = json.bufferViews[accessor.bufferView];
    const wide = { [FLOAT]: 4, [UINT32]: 4, [UINT16]: 2 }[accessor.componentType];
    const size = wide * COMPONENTS[accessor.type];
    if (!wide || (view.byteStride && view.byteStride !== size)) throw new Error(`${name}: 다룰 수 없는 자료 형식`);
    const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return { accessor, size, data: new Uint8Array(binary.subarray(start, start + accessor.count * size)) };
  };

  for (const primitive of json.meshes.flatMap((mesh) => mesh.primitives)) {
    const index = values(primitive.indices);
    const order = index.size === 4 ? new Uint32Array(index.data.buffer) : Uint32Array.from(new Uint16Array(index.data.buffer));
    // 꼭짓점의 순서만 바꾼다. 압축이 잘되고 GPU가 읽기 좋아진다.
    const [remap, count] = MeshoptEncoder.reorderMesh(order, true, false);
    for (const [key, accessorIndex] of Object.entries(primitive.attributes)) {
      const { accessor, size, data } = values(accessorIndex);
      const sorted = new Uint8Array(count * size);
      for (let i = 0; i < accessor.count; i++) {
        if (remap[i] !== 0xffffffff) sorted.set(data.subarray(i * size, (i + 1) * size), remap[i] * size);
      }
      const { bufferView: _view, byteOffset: _offset, ...rest } = accessor;
      primitive.attributes[key] = accessors.push({ ...rest, count, bufferView: packer.packed(sorted, count, size, 'ATTRIBUTES', 34962) }) - 1;
    }
    const small = count <= 65535;
    const list = small ? Uint16Array.from(order) : order;
    primitive.indices = accessors.push({
      bufferView: packer.packed(new Uint8Array(list.buffer), list.length, small ? 2 : 4, 'TRIANGLES', 34963),
      componentType: small ? UINT16 : UINT32, count: list.length, type: 'SCALAR',
    }) - 1;
  }

  const images = await Promise.all(
    (json.images ?? []).map(({ bufferView, mimeType }, i) => toKtx2({ mimeType, data: bytes(json.bufferViews[bufferView]) }, folder, i)),
  );
  json.images = images.map((data, i) => ({ name: json.images[i].name, mimeType: 'image/ktx2', bufferView: packer.plain(data) }));
  json.textures = json.textures?.map(({ source, ...rest }) => ({ ...rest, extensions: { [BASISU]: { source } } }));
  Object.assign(json, { accessors, bufferViews: packer.views });
  json.buffers = [
    { byteLength: packer.size },
    { byteLength: packer.unpacked, extensions: { [MESHOPT]: { fallback: true } } },
  ];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), MESHOPT, BASISU])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), MESHOPT, BASISU])];
  // 원본을 고치고 다시 압축하지 않은 것을 테스트가 알아챈다.
  json.asset.extras = { source: hashOf(file) };
  const result = writeGlb(json, packer.chunks);
  await writeFile(join(TARGET, name), result);
  return { name, before: file.length, after: result.length };
}

await MeshoptEncoder.ready;
await mkdir(TARGET, { recursive: true });
const wanted = process.argv.slice(2);
const names = (await readdir(SOURCE)).filter((name) => name.endsWith('.glb'));
const queue = wanted.map((name) => `${basename(name, '.glb')}.glb`);
if (wanted.length === 0) for (const name of names) if (!(await isCurrent(name))) queue.push(name);
if (queue.length === 0) {
  console.log('모두 최신입니다');
  process.exit();
}
const totals = { before: 0, after: 0 };
const temporary = await mkdtemp(join(tmpdir(), 'swing-models-'));
try {
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let name = queue.shift(); name; name = queue.shift()) {
        const folder = join(temporary, name);
        await mkdir(folder);
        const { before, after } = await compress(name, folder);
        totals.before += before;
        totals.after += after;
        console.log(`${name}: ${(before / 1000).toFixed(0)}KB → ${(after / 1000).toFixed(0)}KB`);
      }
    }),
  );
} finally {
  await rm(temporary, { recursive: true });
}
console.log(`합계 ${(totals.before / 1e6).toFixed(2)}MB → ${(totals.after / 1e6).toFixed(2)}MB`);
