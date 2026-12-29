import * as THREE from 'three';
import type { Collection } from '../game/collection';
import type { Vec3 } from '../physics/vec3';

/** 이보다 멀면 그리지 않는다. */
const VISIBLE_DISTANCE = 220;

/** 떠서 도는 수집품. 한 번의 드로우 콜로 모두 그린다. */
export class CollectibleView {
  readonly object: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private time = 0;

  constructor(private readonly collection: Collection) {
    this.object = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.7),
      new THREE.MeshLambertMaterial({ color: 0x3dffa0, emissive: 0x12a860 }),
      collection.items.length,
    );
    // 흩어진 범위가 도시 전체라 화면 밖 검사가 의미 없다.
    this.object.frustumCulled = false;
  }

  update(camera: Vec3, frameTime: number): void {
    this.time += frameTime;
    this.rotation.setFromAxisAngle(this.up, this.time * 2);
    this.collection.items.forEach(({ x, y, z }, i) => {
      const far = Math.hypot(x - camera.x, y - camera.y, z - camera.z) > VISIBLE_DISTANCE;
      this.size.setScalar(this.collection.has(i) || far ? 0 : 1);
      this.position.set(x, y + Math.sin(this.time * 2 + i) * 0.15, z);
      this.object.setMatrixAt(i, this.matrix.compose(this.position, this.rotation, this.size));
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}
