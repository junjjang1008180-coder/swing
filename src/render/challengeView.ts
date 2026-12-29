import * as THREE from 'three';
import { config } from '../config';
import type { ChallengeRun } from '../game/challengeRun';
import type { Vec3 } from '../physics/vec3';
import type { Challenge } from '../world/challenges';

const HEIGHT = 70;
const START = new THREE.Color(0x3dff8a);
const NEXT = new THREE.Color(0xffc93c);
const LATER = new THREE.Color(0x8a7a4a);

/** 도전의 시작점과 다음 체크포인트를 알리는 빛기둥. 한 번의 드로우 콜로 그린다. */
export class ChallengeView {
  readonly object: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();

  constructor(
    private readonly challenges: readonly Challenge[],
    private readonly run: ChallengeRun,
  ) {
    const { radius } = config.challenge;
    const geometry = new THREE.CylinderGeometry(radius, radius, HEIGHT, 24, 1, true);
    geometry.translate(0, HEIGHT / 2, 0);
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.object = new THREE.InstancedMesh(geometry, material, Math.max(2, challenges.length));
    this.object.frustumCulled = false;
  }

  update(): void {
    const { active, state, next } = this.run;
    const beams: [Vec3, THREE.Color][] = [];
    if (active && state !== 'finished') {
      const { points } = active;
      beams.push([points[next]!, NEXT]);
      if (points[next + 1]) beams.push([points[next + 1]!, LATER]);
    } else {
      for (const { points } of this.challenges) beams.push([points[0]!, START]);
    }
    beams.forEach(([{ x, y, z }, color], i) => {
      this.object.setMatrixAt(i, this.matrix.makeTranslation(x, y, z));
      this.object.setColorAt(i, color);
    });
    this.object.count = beams.length;
    this.object.instanceMatrix.needsUpdate = true;
    this.object.instanceColor!.needsUpdate = true;
  }
}
