import * as THREE from 'three';
import type { KindMatch } from '../world/buildingKinds';
import type { BoxShape } from '../world/shapes';

const UP = new THREE.Vector3(0, 1, 0);
const position = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const scale = new THREE.Vector3();

/**
 * 모델을 충돌 모양에 꼭 맞게 놓는 변환.
 * 조금씩 다른 건물 크기에 맞춰 늘여, 보이는 옥상과 밟는 높이를 같게 한다.
 */
export function placeModel(
  { base, size }: BoxShape,
  { kind, turned }: KindMatch,
  out: THREE.Matrix4,
): THREE.Matrix4 {
  const [width, depth] = turned ? [size.z, size.x] : [size.x, size.z];
  position.set(base.x, base.y, base.z);
  rotation.setFromAxisAngle(UP, turned ? Math.PI / 2 : 0);
  scale.set(width / kind.size.x, size.y / kind.size.y, depth / kind.size.z);
  return out.compose(position, rotation, scale);
}
