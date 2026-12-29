import * as THREE from 'three';
import { rampFaces, type RampShape } from '../world/shapes';

/** 같은 종류의 경사로를 한 번에 그린다. 조각 경계의 선은 속도를 가늠하는 눈금이 된다. */
export function rampMesh(ramps: readonly RampShape[], color: number): THREE.Object3D {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const { points, normal } of ramps.flatMap(rampFaces)) {
    for (let i = 1; i < points.length - 1; i++) {
      for (const p of [points[0]!, points[i]!, points[i + 1]!]) {
        positions.push(p.x, p.y, p.z);
        normals.push(normal.x, normal.y, normal.z);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.8,
    // 그늘에서도 배경보다 눈에 띄게 한다.
    emissive: color,
    emissiveIntensity: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const lines = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 1),
    new THREE.LineBasicMaterial({ color: 0x2b2b2b }),
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return new THREE.Group().add(mesh, lines);
}
