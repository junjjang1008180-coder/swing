import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import type { DistrictId } from './districts';
import { gentleRamp, launchRamp, surfRamp } from './ramps';
import type { BoxLook, BoxShape, Shape } from './shapes';

export type Random = () => number;
/** 청크 한 칸의 한가운데 위치 */
export interface Cell {
  x: number;
  z: number;
}

const between = (random: Random, min: number, max: number) => min + (max - min) * random();
const half = (value: number) => Math.round(value * 2) / 2;

const box = (x: number, z: number, width: number, depth: number, top: number, look: BoxLook, bottom = 0): BoxShape => ({
  base: { x, y: bottom, z },
  size: { x: width, y: top - bottom, z: depth },
  look,
});

interface Lot {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** 큰길과 골목을 남기고 청크를 같은 크기의 필지로 나눈다. */
function lotsOf(cell: Cell, { street, alley, lots }: { street: number; alley: number; lots: number }): Lot[] {
  const inner = config.city.chunkSize - street;
  const size = (inner - alley * (lots - 1)) / lots;
  const offset = (i: number) => -inner / 2 + size / 2 + i * (size + alley);
  return Array.from({ length: lots * lots }, (_, i) => ({
    x: cell.x + offset(i % lots),
    z: cell.z + offset(Math.floor(i / lots)),
    width: size,
    depth: size,
  }));
}

/** 10층 안팎의 빌딩이 짧은 간격으로 이어진 언덕. 버니합으로 달린다. */
function homeBlock(cell: Cell, random: Random): Shape[] {
  const { base, hill, uneven } = config.city.home;
  return lotsOf(cell, config.city.home).map(({ x, z, width, depth }) => {
    const slope = Math.sin(x / 75) * Math.cos(z / 85);
    const top = half(base + hill * slope + between(random, 0, uneven));
    return box(x, z, width - random(), depth - random(), top, 'home');
  });
}

/** 옥상 한가운데의 통신탑. 로프를 거는 곳이다. */
const mast = ({ base, size }: BoxShape, height: number): BoxShape =>
  box(base.x, base.z, 2.5, 2.5, base.y + size.y + height, 'mast', base.y + size.y);

/** 넓은 도로로 떨어진 중간 높이 빌딩. 옥상마다 로프를 걸 통신탑이 있다. */
function officeBlock(cell: Cell, random: Random): Shape[] {
  const { base, uneven, mastHeight } = config.city.office;
  return lotsOf(cell, config.city.office).flatMap(({ x, z, width, depth }) => {
    const top = Math.round(base + between(random, 0, uneven));
    const roof = box(x, z, width - 2 * random(), depth - 2 * random(), top, 'office');
    return [roof, mast(roof, mastHeight)];
  });
}

/** 바깥 모서리로 갈수록 높아지는 고층 빌딩. 중간에 디딜 수 있는 턱이 있다. */
function towerBlock(cell: Cell, random: Random): Shape[] {
  const { base, peak, uneven, mastHeight, ledge } = config.city.tower;
  return lotsOf(cell, config.city.tower).flatMap(({ x, z, width, depth }) => {
    const far = Math.min(x, -z) / (config.city.size / 2);
    const top = Math.round(base + (peak - base) * far + between(random, -uneven, uneven));
    const middle = Math.round(top - between(random, 10, 16));
    const roof = box(x, z, width - ledge * 2, depth - ledge * 2, top, 'tower', middle);
    return [box(x, z, width, depth, middle, 'podium'), roof, mast(roof, mastHeight)];
  });
}

/** 청크 안의 좌표(u, v)를 90도씩 돌려 놓는 도구 */
function turned(cell: Cell, quarter: number) {
  const cos = [1, 0, -1, 0][quarter]!;
  const sin = [0, 1, 0, -1][quarter]!;
  const place = (u: number, y: number, v: number): Vec3 => ({
    x: cell.x + u * cos - v * sin,
    y,
    z: cell.z + u * sin + v * cos,
  });
  return {
    /** u, v 범위와 윗면 높이로 만드는 상자 */
    deck(u0: number, u1: number, v0: number, v1: number, top: number, look: BoxLook = 'site', bottom = 0): BoxShape {
      const { x, z } = place((u0 + u1) / 2, 0, (v0 + v1) / 2);
      const [width, depth] = cos !== 0 ? [u1 - u0, v1 - v0] : [v1 - v0, u1 - u0];
      return box(x, z, width, depth, top, look, bottom);
    },
    /** (u, v)에서 (du, dv) 쪽으로 나아가는 경사로의 시작점 */
    toward(u: number, y: number, v: number, du: number, dv: number) {
      const dx = du * cos - dv * sin;
      const dz = du * sin + dv * cos;
      return { at: place(u, y, v), yaw: Math.atan2(-dx, -dz) };
    },
  };
}

/** 귀퉁이 사이 42m에 놓는 발판 두 개의 자리. 달려서 뛰면 하나씩 디딜 수 있는 간격이다. */
const PLANKS = [-9.33, 9.33];

/** 다리 바닥판의 두께 */
const SLAB = 1.5;

const GENTLE = Math.tan((20 * Math.PI) / 180);

/**
 * 네 귀퉁이의 바닥판을 경사로와 발판으로 잇는 공사장. 가운데에 크레인이 있다.
 * 발판으로 이은 두 변이 있어 경사로를 타지 않아도 지나갈 수 있다.
 */
function siteBlock(cell: Cell, random: Random): Shape[] {
  const { base, craneHeight } = config.city.site;
  const { deck, toward } = turned(cell, Math.floor(random() * 4));
  const h = base + half(random());
  const shapes: Shape[] = [
    deck(21, 47, 21, 47, h),
    deck(-47, -21, 21, 47, h),
    deck(21, 47, -47, -21, h),
    // 한 변은 짧은 발판
    ...PLANKS.map((u, i) => deck(u - 7, u + 7, 30, 38, h + 0.5 + i * 0.5)),
    // 크레인: 기둥과 긴 팔
    deck(-1.5, 1.5, -1.5, 1.5, h + craneHeight, 'mast'),
    deck(-24, 30, -1.5, 1.5, h + craneHeight + 3, 'mast', h + craneHeight),
  ];

  if (random() < 0.5) {
    // 내리막에서 속도를 붙여 점프대로 날아간다.
    const drop = 4;
    const run = drop / GENTLE;
    shapes.push(
      deck(-47, -21, -47, -21, h),
      deck(-21, 9, -39, -29, h - drop, 'podium', h - drop - SLAB),
      ...gentleRamp(toward(-21 + run, h - drop, -34, -1, 0), { length: run, width: 10 }),
      ...launchRamp(toward(-3, h - drop, -34, 1, 0), { length: 12, width: 10, angleDeg: 30 }),
      // 다른 변은 오르막과 내리막으로 넘는 다리
      ...gentleRamp(toward(34, h, -21, 0, 1), { length: run, width: 10 }),
      deck(29, 39, -21, -21 + run, h, 'podium', h - SLAB),
      deck(29, 39, -21 + run, -3, h + drop),
      deck(29, 39, 3, 21 - run, h + drop),
      ...gentleRamp(toward(34, h, 21, 0, -1), { length: run, width: 10 }),
      deck(29, 39, 21 - run, 21, h, 'podium', h - SLAB),
      ...PLANKS.map((v) => deck(-38, -30, v - 7, v + 7, h + 0.5)),
    );
  } else {
    // 긴 오르막으로 높은 바닥판에 올라가 서핑 경사를 타고 내려온다.
    const rise = 42 * Math.tan((16 * Math.PI) / 180);
    shapes.push(
      deck(-47, -21, -47, -21, h + rise),
      deck(-39, -29, -21, 21, h, 'podium', h - SLAB),
      ...gentleRamp(toward(-34, h, 21, 0, -1), { length: 42, width: 10, angleDeg: 16 }),
      ...surfRamp(toward(-21, h + 3, -34, 1, 0), { length: 42, width: 10, fall: 3 }),
      ...PLANKS.map((v) => deck(30, 38, v - 7, v + 7, h + 0.5)),
    );
  }
  return shapes;
}

export const blocks: Record<DistrictId, (cell: Cell, random: Random) => Shape[]> = {
  home: homeBlock,
  office: officeBlock,
  site: siteBlock,
  tower: towerBlock,
};
