import * as THREE from 'three';
import type { Rope } from '../physics/rope';

/** 손 쪽은 카메라에 가까워 굵어 보이므로 가늘게 한다. */
const HAND_RADIUS = 0.004;
const ANCHOR_RADIUS = 0.04;
const UP = new THREE.Vector3(0, 1, 0);

/** 한 손의 로프 선과 걸린 지점 표시 */
export class RopeView {
  readonly object = new THREE.Group();
  private readonly line: THREE.Mesh;
  private readonly marker: THREE.Mesh;
  private readonly hand = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  constructor(
    private readonly side: number,
    color: number,
  ) {
    const material = new THREE.MeshBasicMaterial({ color });
    this.line = new THREE.Mesh(
      new THREE.CylinderGeometry(ANCHOR_RADIUS, HAND_RADIUS, 1, 6),
      material,
    );
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), material);
    this.object.add(this.line, this.marker);
    // 길이가 매번 바뀌므로 화면 밖 판정을 하지 않는다.
    this.line.frustumCulled = false;
  }

  /** hand가 없으면 1인칭으로 보고 화면 아래쪽에서 로프를 그린다. */
  update(camera: THREE.Camera, rope: Rope | null, hand: THREE.Vector3 | null): void {
    this.object.visible = rope !== null;
    if (!rope) return;
    if (hand) {
      this.hand.copy(hand);
    } else {
      camera.updateMatrixWorld();
      this.hand.set(this.side * 0.4, -0.35, -0.5).applyMatrix4(camera.matrixWorld);
    }
    this.anchor.set(rope.anchor.x, rope.anchor.y, rope.anchor.z);
    this.direction.subVectors(this.anchor, this.hand);
    const distance = this.direction.length();
    this.line.position.lerpVectors(this.hand, this.anchor, 0.5);
    this.line.quaternion.setFromUnitVectors(UP, this.direction.divideScalar(distance));
    this.line.scale.set(1, distance, 1);
    this.marker.position.copy(this.anchor);
  }
}
