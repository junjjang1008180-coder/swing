import * as THREE from 'three';
import type { Vec3 } from '../physics/vec3';
import { chunkDetail, distanceToChunk, type Chunk } from '../world/chunks';
import { isRamp, type BoxLook, type BoxShape, type RampKind } from '../world/shapes';
import { gridMaterial } from './boxMaterial';
import { rampMesh } from './rampMesh';

const BUILDING_COLOR = 0x8c8c8c;
/** 구역을 구별할 만큼만 물들인 회색. 로프를 거는 구조물은 노랗게 눈에 띄게 한다. */
const LOOK_COLORS: Record<BoxLook, number> = {
  home: 0xa08a7e,
  office: 0x8291a3,
  site: 0x9c9480,
  tower: 0x8f8aa3,
  podium: 0x77787f,
  mast: 0xf2c230,
  hidden: 0x5b6b62,
};
const colorOf = ({ road, look }: BoxShape): number =>
  road ? ROAD_COLOR : look ? LOOK_COLORS[look] : BUILDING_COLOR;
const ROAD_COLOR = 0x4a4d52;

/** 경사로는 배경보다 눈에 띄게 한다. 파란 계열은 걸을 수 있고, 붉은 계열은 미끄러진다. */
const RAMP_COLORS: Record<RampKind, number> = {
  gentle: 0x4f9fb0,
  launch: 0x3f7fd0,
  surf: 0xe08a3c,
  wall: 0xd0605a,
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const buildingMaterial = gridMaterial({ color: 0xffffff, spacing: 4, lineColor: 0x3a3a3a });
const roadMaterial = gridMaterial({
  color: ROAD_COLOR,
  spacing: 2,
  lineColor: 0x5e6268,
  major: { spacing: 10, color: 0xa0743c },
});
/** 먼 상자는 눈금 없이 한 번에 그린다. */
const farMaterial = new THREE.MeshLambertMaterial();

/** colored면 상자마다 종류에 맞는 색을 준다. */
function instancedBoxes(
  boxes: readonly BoxShape[],
  material: THREE.Material,
  colored: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(unitBox, material, boxes.length);
  const matrix = new THREE.Matrix4();
  boxes.forEach(({ base, size }, i) => {
    matrix.makeScale(size.x, size.y, size.z);
    matrix.setPosition(base.x, base.y + size.y / 2, base.z);
    mesh.setMatrixAt(i, matrix);
  });
  const color = new THREE.Color();
  if (colored) boxes.forEach((box, i) => mesh.setColorAt(i, color.setHex(colorOf(box))));
  // 화면 밖이면 그리지 않도록 상자 전체를 감싸는 범위를 구해 둔다.
  mesh.computeBoundingSphere();
  return mesh;
}

/** 청크 하나의 화면 모양. 거리에 따라 자세한 모양과 단순한 모양을 바꾼다. */
export class ChunkView {
  readonly object = new THREE.Group();
  private readonly near = new THREE.Group();
  private readonly far = new THREE.Group();

  constructor(private readonly chunk: Chunk) {
    const boxes = chunk.shapes.filter((shape): shape is BoxShape => !isRamp(shape));
    const roads = boxes.filter((box) => box.road);
    const buildings = boxes.filter((box) => !box.road);
    if (roads.length > 0) this.near.add(instancedBoxes(roads, roadMaterial, false));
    if (buildings.length > 0) this.near.add(instancedBoxes(buildings, buildingMaterial, true));

    if (boxes.length > 0) this.far.add(instancedBoxes(boxes, farMaterial, true));
    this.object.add(this.near, this.far);

    // 경사로는 수가 적고 멀리서도 길잡이가 되므로 늘 같은 모양으로 그린다.
    for (const kind of Object.keys(RAMP_COLORS) as RampKind[]) {
      const ramps = chunk.shapes.filter(isRamp).filter((shape) => shape.ramp === kind);
      if (ramps.length > 0) this.object.add(rampMesh(ramps, RAMP_COLORS[kind]));
    }
  }

  update(camera: Vec3): void {
    const detail = chunkDetail(distanceToChunk(camera, this.chunk));
    this.object.visible = detail !== 'hidden';
    this.near.visible = detail === 'near';
    this.far.visible = detail === 'far';
  }
}
