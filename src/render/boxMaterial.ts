import * as THREE from 'three';
import { config } from '../config';

/** 눈금이 사라지는 거리. 품질을 바꾸면 모든 눈금 재질에 바로 반영된다. */
export const gridFade = { value: config.quality[config.options.quality].nearDistance };

interface GridStyle {
  color: number;
  /** 눈금 간격(m)과 색 */
  spacing: number;
  lineColor: number;
  /** 더 굵은 간격의 눈금 */
  major?: { spacing: number; color: number };
}

/**
 * 크기를 늘린 단위 상자에 모서리 선과 눈금을 그리는 재질.
 * 선을 도형으로 만들지 않아 건물이 많아도 드로우 콜과 정점이 늘지 않는다.
 */
export function gridMaterial({ color, spacing, lineColor, major }: GridStyle): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ color });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      gridSpacing: { value: spacing },
      gridColor: { value: new THREE.Color(lineColor) },
      majorSpacing: { value: major?.spacing ?? 0 },
      majorColor: { value: new THREE.Color(major?.color ?? lineColor) },
      gridFade,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBoxPosition;
        varying vec3 vBoxSize;
        varying vec3 vBoxFace;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBoxSize = vec3(
          length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)
        );
        vBoxPosition = (position + 0.5) * vBoxSize;
        vBoxFace = abs(normal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBoxPosition;
        varying vec3 vBoxSize;
        varying vec3 vBoxFace;
        uniform float gridSpacing;
        uniform vec3 gridColor;
        uniform float majorSpacing;
        uniform vec3 majorColor;
        uniform float gridFade;

        float strongest(vec3 v) { return max(v.x, max(v.y, v.z)); }

        // 선에 가까울수록 1. pixel은 화면 한 칸이 차지하는 길이다.
        vec3 lineAt(vec3 distanceToLine, vec3 pixel) {
          return 1.0 - smoothstep(vec3(0.0), pixel * 1.3, distanceToLine);
        }

        // 간격이 화면 몇 칸보다 좁아지면 어른거리지 않게 지운다.
        float gridLine(vec3 p, vec3 pixel, vec3 plane, float spacing) {
          vec3 toLine = abs(fract(p / spacing - 0.5) - 0.5) * spacing;
          vec3 readable = 1.0 - smoothstep(0.1 * spacing, 0.4 * spacing, pixel);
          return strongest(lineAt(toLine, pixel) * readable * plane);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // 층 눈금은 옥상에서부터 센다.
          vec3 p = vec3(vBoxPosition.x, vBoxSize.y - vBoxPosition.y, vBoxPosition.z);
          vec3 pixel = max(fwidth(p), vec3(1e-4));
          vec3 plane = step(vBoxFace, vec3(0.5));
          float fade = 1.0 - smoothstep(gridFade * 0.5, gridFade, vFogDepth);
          float edge = strongest(lineAt(min(p, vBoxSize - p), pixel) * plane);
          float line = max(edge, gridLine(p, pixel, plane, gridSpacing));
          diffuseColor.rgb = mix(diffuseColor.rgb, gridColor, line * fade);
          if (majorSpacing > 0.0) {
            float strong = gridLine(p, pixel, plane, majorSpacing);
            diffuseColor.rgb = mix(diffuseColor.rgb, majorColor, strong * fade);
          }
        }`,
      );
  };
  return material;
}

/**
 * 안개를 화면 깊이가 아니라 실제 거리로 계산한다. 그래야 넓은 화면의 가장자리에서 먼 청크가 튀어나오지 않는다.
 * 큰 면에서도 정확하도록 거리는 픽셀마다 구한다.
 */
export function useRadialFog(): void {
  const chunk = THREE.ShaderChunk;
  chunk.fog_pars_vertex = chunk.fog_pars_vertex.replace(
    'varying float vFogDepth;',
    'varying vec3 vFogPosition;',
  );
  chunk.fog_vertex = chunk.fog_vertex.replace(
    'vFogDepth = - mvPosition.z;',
    'vFogPosition = mvPosition.xyz;',
  );
  chunk.fog_pars_fragment = chunk.fog_pars_fragment.replace(
    'varying float vFogDepth;',
    'varying vec3 vFogPosition;\n#define vFogDepth length( vFogPosition )',
  );
}
