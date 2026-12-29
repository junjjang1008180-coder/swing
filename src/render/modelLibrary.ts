import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildingKinds, type BuildingKind } from '../world/buildingKinds';

/** 재질 하나로 그리는 모델의 조각 */
export interface ModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}
export type Model = readonly ModelPart[];
export type Models = ReadonlyMap<BuildingKind, Model>;
type Fetcher = (url: string) => Promise<Response>;

/** 충돌 모양과 이보다 많이 다르면 경고한다. */
const TOLERANCE = 0.05;
/** 이름이 이렇게 시작하는 물체는 옥상 장식으로 보고 크기를 잴 때 뺀다. */
const DECORATION = /^deco/i;
const GLB_MAGIC = 0x46546c67;

const percent = (ratio: number) => `${ratio > 0 ? '+' : ''}${(ratio * 100).toFixed(1)}%`;

/** 표의 크기와 다른 점을 적는다. 문제가 없으면 빈 배열. */
function sizeProblems({ size }: BuildingKind, bounds: THREE.Box3): string[] {
  const actual = bounds.getSize(new THREE.Vector3());
  const problems = ([['가로', 'x'], ['높이', 'y'], ['깊이', 'z']] as const).flatMap(([label, axis]) => {
    const off = actual[axis] / size[axis] - 1;
    return Math.abs(off) > TOLERANCE
      ? [`${label} ${actual[axis].toFixed(2)}m (표 ${size[axis]}m, ${percent(off)})`]
      : [];
  });
  const middle = bounds.getCenter(new THREE.Vector3());
  const moved = Math.max(
    Math.abs(middle.x) / size.x,
    Math.abs(middle.z) / size.z,
    Math.abs(bounds.min.y) / size.y,
  );
  if (moved > TOLERANCE) problems.push('원점이 바닥 한가운데가 아님');
  return problems;
}

/** 물체들을 재질별로 합쳐 드로우 콜을 줄인다. 합칠 수 없으면 따로 둔다. */
function toParts(meshes: readonly THREE.Mesh[]): ModelPart[] {
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const mesh of meshes) {
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry]);
  }
  const signature = (geometry: THREE.BufferGeometry) =>
    `${geometry.index !== null} ${Object.keys(geometry.attributes).sort().join()}`;
  return [...byMaterial].flatMap(([material, geometries]) => {
    const alike = new Set(geometries.map(signature)).size === 1;
    const merged = geometries.length > 1 && alike ? mergeGeometries(geometries) : null;
    return (merged ? [merged] : geometries).map((geometry) => ({ geometry, material }));
  });
}

/** 종류와 이름이 같은 GLB를 불러온다. 없거나 쓸 수 없으면 null이고, 그 건물은 회색 도형으로 남는다. */
export async function loadModel(kind: BuildingKind, fetcher: Fetcher = fetch): Promise<Model | null> {
  const file = `${kind.name}.glb`;
  try {
    const response = await fetcher(`${import.meta.env.BASE_URL}models/${file}`);
    // 개발 서버는 없는 파일에 404 대신 첫 화면의 HTML을 돌려준다.
    const missing =
      response.status === 404 || response.headers.get('content-type')?.includes('text/html');
    if (missing) return null;
    if (!response.ok) throw new Error(`서버 응답 ${response.status}`);
    const data = await response.arrayBuffer();
    if (data.byteLength < 12 || new DataView(data).getUint32(0, true) !== GLB_MAGIC) {
      throw new Error('GLB 파일이 아닙니다');
    }

    const { scene } = await new GLTFLoader().parseAsync(data, '');
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    const bounds = new THREE.Box3();
    const visit = (object: THREE.Object3D, decoration: boolean) => {
      const extra = decoration || DECORATION.test(object.name);
      if (object instanceof THREE.Mesh) {
        meshes.push(object);
        if (!extra) {
          object.geometry.computeBoundingBox();
          bounds.union(object.geometry.boundingBox!.clone().applyMatrix4(object.matrixWorld));
        }
      }
      for (const child of object.children) visit(child, extra);
    };
    visit(scene, false);
    if (bounds.isEmpty()) throw new Error('건물 몸체가 없습니다');

    const problems = sizeProblems(kind, bounds);
    if (problems.length > 0) {
      console.warn(`모델 ${file}의 크기가 충돌 모양과 다릅니다: ${problems.join(', ')}`);
    }
    return toParts(meshes);
  } catch (error) {
    console.warn(`모델 ${file}를 불러오지 못해 회색 도형을 씁니다`, error);
    return null;
  }
}

export async function loadModels(fetcher?: Fetcher): Promise<Models> {
  const loaded = await Promise.all(
    buildingKinds.map(async (kind) => [kind, await loadModel(kind, fetcher)] as const),
  );
  return new Map(loaded.filter((entry): entry is [BuildingKind, Model] => entry[1] !== null));
}
