import type { Vec3 } from '../physics/vec3';
import { buildingKinds, matchKind } from '../world/buildingKinds';
import type { BoxShape } from '../world/shapes';

/** wall은 벽에 난 창, glass는 세로 창틀이 있는 유리벽, frame은 그물을 두른 공사장 골조 */
export type FacadeStyle = 'wall' | 'glass' | 'frame';

/** 상자에 그리는 창문 무늬. 길이는 m, 색은 sRGB다. */
export interface Facade {
  style: FacadeStyle;
  /** 면마다의 창 칸 수. x는 가로로 난 면, z는 깊이로 난 면 */
  bays: { x: number; z: number };
  /** 모서리 기둥의 폭 */
  pier: number;
  floors: number;
  lobby: number;
  /** 맨 위층과 옥상 사이의 띠 */
  band: number;
  /** 한 칸에서 창이 차지하는 자리: 왼쪽, 오른쪽, 아래, 위의 비율 */
  window: readonly [number, number, number, number];
  /** 창 대신 환기창을 두는 층. 셋까지 */
  louvers: readonly number[];
  wall: number;
  corner: number;
  trim: number;
  glass: number;
  roof: number;
}

type Design = Omit<Facade, 'bays'> & { bay: number };

const PUNCHED = [0.15, 0.85, 0.26, 0.83] as const;
const RIBBON = [0.01, 0.99, 0.33, 0.88] as const;
const CURTAIN = [0.03, 0.97, 0.18, 0.99] as const;
const PANEL = [0.05, 0.95, 0, 0.88] as const;

const BRONZE = { wall: 0x42342c, corner: 0x9e8c78, glass: 0x6d5443 };
const TEAL = { wall: 0x223a42, corner: 0x829092, glass: 0x3b696e };
const NAVY = { wall: 0x1c243a, corner: 0x78808e, glass: 0x35456c };

const body = (floors: number, louvers: number[], colors: typeof BRONZE): Design => ({
  style: 'glass', bay: 2.3, pier: 1.2, floors, lobby: 5, band: 1.2, window: CURTAIN, louvers,
  trim: 0xe2dac8, roof: 0x9c9994, ...colors,
});
const top = (floors: number): Design => ({
  style: 'glass', bay: 2.3, pier: 0.5, floors, lobby: 0.6, band: 1, window: CURTAIN, louvers: [],
  wall: 0x282e3e, corner: 0x9698a2, trim: 0xe2dac8, glass: 0x455370, roof: 0x626b7f,
});
const site = (design: Partial<Design> & Pick<Design, 'bay' | 'floors' | 'wall' | 'roof'>): Design => ({
  style: 'frame', pier: 0.3, lobby: 0, band: 0.3, window: PANEL, louvers: [],
  corner: design.wall, trim: design.roof, glass: 0x446a53, ...design,
});

/** 모델마다 멀리서 보이는 모습. 층 수와 색은 tools/blender/의 STYLES와 맞춘다. */
const designs: Readonly<Record<string, Design>> = {
  'home-low': {
    style: 'wall', bay: 2.3, pier: 1.65, floors: 9, lobby: 4.4, band: 1.15, window: PUNCHED, louvers: [],
    wall: 0xcec2ac, corner: 0xbcb09c, trim: 0xded6c6, glass: 0x465565, roof: 0x91918f,
  },
  'home-mid': {
    style: 'wall', bay: 2.3, pier: 1.65, floors: 9, lobby: 4.3, band: 1, window: RIBBON, louvers: [],
    wall: 0xb07054, corner: 0xa0664e, trim: 0xd6c8b6, glass: 0x45505e, roof: 0x477f5f,
  },
  'home-high': {
    style: 'glass', bay: 2.3, pier: 1.65, floors: 10, lobby: 4.6, band: 1.2, window: CURTAIN, louvers: [],
    wall: 0x3a3c40, corner: 0x5c5e64, trim: 0xc4bcb0, glass: 0x52606a, roof: 0x975a44,
  },
  'office-low': {
    style: 'wall', bay: 2.3, pier: 0.95, floors: 16, lobby: 4.6, band: 1.1, window: RIBBON, louvers: [],
    wall: 0xc0b098, corner: 0xbaaa92, trim: 0xc6bcaa, glass: 0x45505e, roof: 0x91918f,
  },
  'office-high': {
    style: 'glass', bay: 2.3, pier: 0.95, floors: 17, lobby: 5, band: 1.4, window: CURTAIN, louvers: [8],
    wall: 0x2c3e50, corner: 0x808e9c, trim: 0xbcc4ca, glass: 0x477189, roof: 0x477f5f,
  },
  'tower-body-1': body(14, [7], BRONZE),
  'tower-body-2': body(18, [9], BRONZE),
  'tower-body-3': body(22, [7, 15], TEAL),
  'tower-body-4': body(26, [8, 17], TEAL),
  'tower-body-5': body(32, [8, 16, 24], NAVY),
  'tower-body-6': body(41, [10, 20, 30], NAVY),
  'tower-top-low': top(3),
  'tower-top-high': top(4),
  'site-deck': site({ bay: 5.1, floors: 10, wall: 0xaaa498, roof: 0xa29d93 }),
  'site-deck-high': site({ bay: 5.1, floors: 13, wall: 0xaaa498, roof: 0xa29d93 }),
  'site-plank': site({ bay: 2.3, floors: 15, wall: 0xa68255, roof: 0xb28f60 }),
  'site-bridge': site({ bay: 3.4, floors: 11, wall: 0x8a4232, roof: 0xb28f60 }),
};

const kindSize = new Map(buildingKinds.map(({ name, size }) => [name, size]));

const LOW = ['home-low', 'home-mid', 'home-high', 'office-low'];
const HIGH = ['office-high', 'office-low', 'tower-body-1', 'tower-body-3', 'tower-body-5'];
const FLOOR = 3.3;
/** 시험 구역 건물의 모서리 기둥에 남기는 최소 폭 */
const PIER = 0.9;

/** 크기가 제각각인 시험 구역 건물에, 모델과 같은 모습을 크기에 맞춰 입힌다. */
function blockFacade({ base, size }: BoxShape): Facade {
  const names = size.y < 50 ? LOW : HIGH;
  const { bay, ...design } = designs[names[Math.abs(Math.round(base.x * 3 + base.z)) % names.length]!]!;
  const floors = Math.round((size.y - design.lobby - design.band) / FLOOR);
  const count = (width: number) => Math.round((width - PIER * 2) / bay);
  const louvers = floors > 14 && design.style === 'glass' ? [Math.round(floors / 2)] : [];
  return { ...design, pier: PIER, floors, louvers, bays: { x: count(size.x), z: count(size.z) } };
}

/** 상자에 그릴 창문 무늬. 창이 없는 것은 null. */
export function facadeOf(box: BoxShape): Facade | null {
  if (box.look === 'block') return blockFacade(box);
  const match = matchKind(box);
  const found = match && designs[match.kind.name];
  if (!found) return null;
  const { bay, ...design } = found;
  const model: Vec3 = kindSize.get(match.kind.name)!;
  const [width, depth] = match.turned ? [model.z, model.x] : [model.x, model.z];
  const stretch = box.size.y / model.y;
  const count = (side: number) => Math.max(1, Math.round((side - design.pier * 2) / bay));
  return {
    ...design,
    lobby: design.lobby * stretch,
    band: design.band * stretch,
    bays: { x: count(width), z: count(depth) },
  };
}
