import { vec3 } from '../physics/vec3';
import { isRamp, type BoxShape, type Shape, type Zone } from './shapes';

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const TILE = 100;
/** 큰길 구멍의 폭의 절반. 건물에 닿지 않는 가장 넓은 것을 고른다. */
const STREET_HALVES = [8, 5, 2];
/** 큰길 구멍을 막히지 않은 만큼만 뚫도록 나누는 길이 */
const SEGMENT = 10;
/** 구멍과 건물, 구멍과 구멍 사이에 남기는 도로의 폭 */
const KERB = 1;
const GAP = 2;

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({ minX, maxX, minZ, maxZ });
const near = (a: Rect, b: Rect, margin: number) =>
  a.minX < b.maxX + margin && a.maxX > b.minX - margin && a.minZ < b.maxZ + margin && a.maxZ > b.minZ - margin;

/** 땅에 닿은 모양이 차지하는 자리. 공중에 뜬 것은 null. */
function footprint(shape: Shape): Rect | null {
  if (isRamp(shape)) {
    const points = shape.sections.flat();
    if (Math.min(...points.map(({ y }) => y)) > 0.5) return null;
    const [xs, zs] = [points.map(({ x }) => x), points.map(({ z }) => z)];
    return rect(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs));
  }
  const { base, size, road } = shape;
  if (road || base.y > 0.5) return null;
  return rect(base.x - size.x / 2, base.x + size.x / 2, base.z - size.z / 2, base.z + size.z / 2);
}

/** 두 칸 사이의 큰길을 따라 뚫는 구멍. 막힌 토막에서 끊는다. */
function streetHoles(line: number, start: number, turned: boolean, isClear: (hole: Rect) => boolean): Rect[] {
  const hole = (half: number, from: number, to: number) =>
    turned ? rect(from, to, line - half, line + half) : rect(line - half, line + half, from, to);
  const found: Rect[] = [];
  let open: { half: number; from: number; to: number } | null = null;
  const close = () => {
    if (open) found.push(hole(open.half, open.from, open.to));
    open = null;
  };
  // 네거리는 도로로 남긴다.
  for (let from = start + SEGMENT; from < start + TILE - SEGMENT; from += SEGMENT) {
    const to = from + SEGMENT;
    const half = STREET_HALVES.find((width) => isClear(hole(width, from, to)));
    if (open && open.half === half) {
      open.to = to;
      continue;
    }
    close();
    if (half) open = { half, from, to };
  }
  close();
  return found;
}

/** 칸 안쪽의 빈 땅에 뚫을 만한 구멍. 큰 것부터 시도한다. */
function innerHoles(x: number, z: number): Rect[] {
  const cells = [-35, -25, -15, -5, 5, 15, 25].flatMap((u) =>
    [-35, -25, -15, -5, 5, 15, 25].map((v) => rect(x + u, x + u + 10, z + v, z + v + 10)),
  );
  return [
    // 건물 네 채 사이의 십자 골목
    rect(x - 6, x + 6, z - 40, z + 40),
    rect(x - 40, x - 8, z - 6, z + 6),
    rect(x + 8, x + 40, z - 6, z + 6),
    // 크레인 둘레의 빈터
    ...[-20, 4].flatMap((u) => [-20, 4].map((v) => rect(x + u, x + u + 16, z + v, z + v + 16))),
    ...cells,
  ];
}

/** 구멍을 뺀 나머지를 직사각형으로 나눈다. */
function cut(tile: Rect, holes: readonly Rect[]): Rect[] {
  let pieces = [tile];
  for (const hole of holes) {
    pieces = pieces.flatMap((piece) => {
      if (!near(piece, hole, 0)) return [piece];
      const minZ = Math.max(piece.minZ, hole.minZ);
      const maxZ = Math.min(piece.maxZ, hole.maxZ);
      return [
        rect(piece.minX, piece.maxX, piece.minZ, minZ),
        rect(piece.minX, piece.maxX, maxZ, piece.maxZ),
        rect(piece.minX, Math.max(piece.minX, hole.minX), minZ, maxZ),
        rect(Math.min(piece.maxX, hole.maxX), piece.maxX, minZ, maxZ),
      ].filter((r) => r.maxX - r.minX > 1e-6 && r.maxZ - r.minZ > 1e-6);
    });
  }
  return pieces;
}

/** 원점을 중심으로 size x size의 도로를 깔고, 건물이 서지 않은 곳에 구멍을 뚫는다. 구멍은 큰길을 따라 놓인다. */
export function createFloor(size: number, shapes: readonly Shape[]): { roads: BoxShape[]; holes: Zone[] } {
  const starts = Array.from({ length: size / TILE }, (_, i) => i * TILE - size / 2);
  const taken = shapes.map(footprint).filter((found) => found !== null);
  const holes: Rect[] = [];
  const isClear = (hole: Rect) => !taken.some((other) => near(hole, other, KERB));

  for (const line of starts.slice(1)) {
    for (const start of starts) {
      holes.push(...streetHoles(line, start, false, isClear), ...streetHoles(line, start, true, isClear));
    }
  }
  for (const x of starts) {
    for (const z of starts) {
      for (const hole of innerHoles(x + TILE / 2, z + TILE / 2)) {
        if (isClear(hole) && !holes.some((other) => near(hole, other, GAP))) holes.push(hole);
      }
    }
  }

  const roads = starts.flatMap((x) =>
    starts.flatMap((z) => {
      const tile = rect(x, x + TILE, z, z + TILE);
      return cut(tile, holes.filter((hole) => near(tile, hole, 0))).map(({ minX, maxX, minZ, maxZ }) => ({
        base: vec3((minX + maxX) / 2, -1, (minZ + maxZ) / 2),
        size: vec3(maxX - minX, 1, maxZ - minZ),
        road: true,
      }));
    }),
  );
  return {
    roads,
    holes: holes.map(({ minX, maxX, minZ, maxZ }) => ({ min: vec3(minX, -1, minZ), max: vec3(maxX, 0, maxZ) })),
  };
}
