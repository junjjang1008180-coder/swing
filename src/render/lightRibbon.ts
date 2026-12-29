import * as THREE from 'three';

const POINTS = 12;
const SEGMENT = 0.1;
/** 이보다 멀리 옮겨지면 순간이동으로 보고 새로 늘어뜨린다. */
const JUMP = 4;

/** 등에서 뒤로 흐르는 빛의 띠. 움직임을 늦게 따라가며 끌린다. */
export class LightRibbon {
  readonly object: THREE.Mesh;
  private readonly points = Array.from({ length: POINTS }, () => new THREE.Vector3(Infinity, 0, 0));
  private readonly positions = new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3);
  private readonly step = new THREE.Vector3();
  private time = 0;

  constructor(
    color: number,
    private readonly width: number,
    private readonly phase: number,
  ) {
    const geometry = new THREE.BufferGeometry();
    const { r, g, b } = new THREE.Color(color);
    const colors: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < POINTS; i++) {
      const alpha = 0.95 * (1 - i / (POINTS - 1)) ** 1.3;
      for (let side = 0; side < 2; side++) colors.push(r, g, b, alpha);
      const at = i * 2;
      if (i > 0) index.push(at - 2, at - 1, at, at, at - 1, at + 1);
    }
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(index);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.object = new THREE.Mesh(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 2;
  }

  get tip(): THREE.Vector3 {
    return this.points[POINTS - 1]!;
  }

  /** root에 매단다. right는 띠의 폭이 놓이는 방향, back은 가만히 있을 때 살짝 뜨는 쪽이다. */
  update(root: THREE.Vector3, right: THREE.Vector3, back: THREE.Vector3, dt: number): void {
    this.time += dt;
    const first = this.points[0]!;
    if (!(first.distanceTo(root) < JUMP)) {
      this.points.forEach((point, i) => point.copy(root).addScaledVector(back, i * SEGMENT * 0.4).setY(root.y - i * SEGMENT * 0.9));
    }
    first.copy(root);
    for (let i = 1; i < POINTS; i++) {
      const point = this.points[i]!;
      const before = this.points[i - 1]!;
      point.y -= 1.6 * dt;
      point.addScaledVector(back, 0.7 * dt);
      point.addScaledVector(right, Math.sin(this.time * 5 + this.phase - i * 0.6) * 0.25 * dt);
      this.step.subVectors(point, before);
      const length = this.step.length();
      if (length > SEGMENT) point.copy(before).addScaledVector(this.step, SEGMENT / length);
    }
    this.points.forEach(({ x, y, z }, i) => {
      const half = (this.width / 2) * (1 - (i / POINTS) * 0.7);
      this.positions.setXYZ(i * 2, x - right.x * half, y - right.y * half, z - right.z * half);
      this.positions.setXYZ(i * 2 + 1, x + right.x * half, y + right.y * half, z + right.z * half);
    });
    this.positions.needsUpdate = true;
  }
}
