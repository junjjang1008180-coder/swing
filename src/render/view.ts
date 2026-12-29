import * as THREE from 'three';
import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import type { BoxShape } from '../world/shapes';

/** Three.js 장면, 카메라, 렌더러를 관리한다. */
export class View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(
    config.view.fovDeg,
    1,
    config.view.near,
    config.view.far,
  );

  constructor(canvas: HTMLCanvasElement, boxes: readonly BoxShape[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color(0xb8c4d0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667077, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(30, 60, 20);
    this.scene.add(sun);

    const material = new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 0.9 });
    for (const { base, size } of boxes) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
      mesh.position.set(base.x, base.y + size.y / 2, base.z);
      this.scene.add(mesh);
    }
    const grid = new THREE.GridHelper(200, 100, 0x555555, 0x777777);
    grid.position.y = 0.01;
    this.scene.add(grid);

    this.camera.rotation.order = 'YXZ';
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  render(feet: Vec3, yaw: number, pitch: number): void {
    this.camera.position.set(feet.x, feet.y + config.player.eyeHeight, feet.z);
    this.camera.rotation.set(pitch, yaw, 0);
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, config.view.maxPixelRatio));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
