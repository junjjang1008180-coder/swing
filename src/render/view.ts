import * as THREE from 'three';
import { config } from '../config';
import type { Vec3 } from '../physics/vec3';
import type { Scene } from '../world/shapes';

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

  constructor(canvas: HTMLCanvasElement, { boxes, floor }: Scene) {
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
    this.scene.add(
      floorLines(floor.width, floor.length, 2, 0x7a7a7a, 0.005),
      floorLines(floor.width, floor.length, 10, 0xf0a040, 0.01),
    );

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

/** 속도와 거리를 가늠할 바닥 눈금 */
function floorLines(
  width: number,
  length: number,
  spacing: number,
  color: number,
  y: number,
): THREE.LineSegments {
  const points: number[] = [];
  for (let z = -length / 2; z <= length / 2; z += spacing) {
    points.push(-width / 2, y, z, width / 2, y, z);
  }
  for (let x = -width / 2; x <= width / 2; x += spacing) {
    points.push(x, y, -length / 2, x, y, length / 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color }));
}
