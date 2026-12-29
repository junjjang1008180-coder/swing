import * as THREE from 'three';
import type { BoxShape } from '../world/shapes';
import { gridFade } from './boxMaterial';
import { facadeOf, type FacadeStyle } from './facades';

const STYLES: Record<FacadeStyle, number> = { wall: 1, glass: 2, frame: 3 };
const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** 상자마다 다른 창문 무늬의 값을 담은 단위 상자. 무늬가 없는 상자는 instanceColor 한 색으로 그린다. */
export function facadeGeometry(boxes: readonly BoxShape[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(unitBox.index);
  for (const name of ['position', 'normal']) geometry.setAttribute(name, unitBox.getAttribute(name));

  const facades = boxes.map(facadeOf);
  const add = (name: string, width: number, read: (facade: NonNullable<(typeof facades)[number]>) => readonly number[]) => {
    const values = new Float32Array(boxes.length * width);
    facades.forEach((facade, i) => facade && values.set(read(facade), i * width));
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, width));
  };
  const color = new THREE.Color();
  const linear = (hex: number) => color.setHex(hex).toArray();
  add('facadeGrid', 4, ({ bays, floors, style }) => [bays.x, bays.z, floors, STYLES[style]]);
  // 환기층 셋을 수 하나에 담는다. 층은 64보다 적다.
  add('facadeEdge', 4, ({ pier, lobby, band, louvers: [a = 0, b = 0, c = 0] }) => [pier, lobby, band, a + b * 64 + c * 4096]);
  add('facadeWindow', 4, ({ window }) => window);
  add('facadeCorner', 3, ({ corner }) => linear(corner));
  add('facadeTrim', 3, ({ trim }) => linear(trim));
  add('facadeGlass', 3, ({ glass }) => linear(glass));
  add('facadeRoof', 3, ({ roof }) => linear(roof));
  return geometry;
}

const VARYINGS = /* glsl */ `
  varying vec3 vBox;
  varying vec3 vBoxSize;
  varying vec3 vBoxNormal;
  flat varying float vSeed;
  flat varying vec4 vGrid;
  flat varying vec4 vEdge;
  flat varying vec4 vWindow;
  flat varying vec3 vCorner;
  flat varying vec3 vTrim;
  flat varying vec3 vGlass;
  flat varying vec3 vRoof;`;

const PATTERN = /* glsl */ `
  uniform float gridFade;
  float facadeGlow = 0.0;

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // 0에서 x까지 [a, b] 자리의 띠가 차지하는 길이. 띠는 1마다 되풀이된다.
  float covered(float x, float a, float b) {
    return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a);
  }
  // 화면 한 칸이 덮는 폭 w만큼 평균을 내, 멀리서도 창이 어른거리지 않는다.
  float stripes(float x, float a, float b, float w) {
    w = max(w, 1e-4);
    return clamp((covered(x + w * 0.5, a, b) - covered(x - w * 0.5, a, b)) / w, 0.0, 1.0);
  }
  float within(float x, float a, float b, float w) {
    w = max(w, 1e-4);
    return clamp((x - a) / w + 0.5, 0.0, 1.0) * clamp((b - x) / w + 0.5, 0.0, 1.0);
  }

  vec3 roofColor(vec2 size, vec2 p) {
    vec2 w = fwidth(p);
    vec2 toEdge = min(p, size - p);
    vec2 cells = max(floor(size / 5.0 + 0.5), 1.0);
    vec2 tile = p / size * cells;
    vec2 tw = fwidth(tile);
    vec3 color = vRoof * (0.93 + 0.14 * hash(vec3(floor(tile), vSeed)) * (1.0 - smoothstep(0.2, 1.0, max(tw.x, tw.y))));
    float seam = max(stripes(tile.x + 0.5, 0.492, 0.508, tw.x), stripes(tile.y + 0.5, 0.492, 0.508, tw.y));
    color *= 1.0 - 0.35 * seam;
    float edge = max(1.0 - smoothstep(0.4 - w.x, 0.4 + w.x, toEdge.x), 1.0 - smoothstep(0.4 - w.y, 0.4 + w.y, toEdge.y));
    return mix(color, vTrim, edge);
  }

  vec3 wallColor(vec3 wall, float width, float bays, vec2 p) {
    vec2 pixel = fwidth(p);
    float style = vGrid.w;
    float height = vBoxSize.y;
    float pier = vEdge.x;
    float eaves = height - vEdge.z;
    vec2 cell = vec2((p.x - pier) / (width - pier * 2.0) * bays, (p.y - vEdge.y) / (eaves - vEdge.y) * vGrid.z);
    vec2 w = fwidth(cell);
    float level = floor(cell.y);
    // 층마다, 면마다 무늬가 달라 보이게 하는 난수. 창이 화면 한 칸보다 작아지면 평균으로 돌아간다.
    float sharp = 1.0 - smoothstep(0.35, 1.2, max(w.x, w.y));
    vec3 room = vec3(floor(cell), vSeed + dot(vBoxNormal, vec3(3.0, 5.0, 7.0)));
    float pick = hash(room);
    float shade = hash(room + 17.0);
    vec2 inside = fract(cell);
    float up = clamp((inside.y - vWindow.z) / (vWindow.w - vWindow.z), 0.0, 1.0);

    vec3 pane;
    if (style > 2.5) {
      // 공사장: 그물 사이에 콘크리트 블록과 거푸집이 섞인다.
      vec3 other = pick < 0.17 ? vec3(0.31, 0.29, 0.26) : vec3(0.38, 0.22, 0.10);
      pane = mix(vGlass, mix(vGlass, other, step(pick, 0.33)), sharp) * (0.9 + 0.2 * shade * sharp);
      pane = mix(pane, vec3(0.2, 0.2, 0.14), (1.0 - sharp) * 0.25);
    } else {
      pane = vGlass * mix(1.0, (0.55 + 0.9 * up) * (0.8 + 0.4 * shade), sharp);
      float blind = step(0.72, shade) * step(1.0 - fract(shade * 7.0) * 0.7, up);
      pane = mix(pane, vec3(0.27, 0.27, 0.25), blind * sharp);
      float lit = mix(0.13, step(pick, 0.13), sharp);
      vec3 lamp = mix(vec3(0.62, 0.34, 0.14), vec3(1.0, 0.74, 0.36), mix(0.5, up, sharp));
      pane = mix(pane, lamp, lit);
      // 멀어질수록 불빛이 또렷해진다. 모델에서 이 무늬로 바뀌는 거리에서는 밝기가 같다.
      facadeGlow = lit * smoothstep(gridFade * 0.9, gridFade * 2.0, vFogDepth) * 0.9;
      // 가까이에서 보이는 창틀과, 안으로 들어간 창의 그늘
      float frame = max(stripes(cell.x, 0.49, 0.51, w.x), 1.0 - stripes(cell.x, vWindow.x + 0.02, vWindow.y - 0.02, w.x));
      pane *= 1.0 - 0.6 * frame * sharp;
      pane *= 1.0 - 0.35 * smoothstep(0.88, 1.0, up) * sharp;
    }

    float across = stripes(cell.x, vWindow.x, vWindow.y, w.x);
    float upright = stripes(cell.y, vWindow.z, vWindow.w, w.y);
    vec3 gap = style > 1.5 && style < 2.5 ? mix(vTrim, wall, 0.35) : wall;
    // 벽을 두른 판의 이음새
    float joint = style < 1.5 ? stripes(cell.y, 0.0, 0.012, w.y) * sharp : 0.0;
    vec3 color = mix(gap, mix(wall, pane, upright), across) * (1.0 - 0.35 * joint);
    float open = across * upright;

    float vents = vEdge.w;
    vec3 floors = vec3(mod(vents, 64.0), mod(floor(vents / 64.0), 64.0), floor(vents / 4096.0));
    if (level > 0.5 && any(lessThan(abs(floors - level), vec3(0.5)))) {
      float slats = stripes(inside.y * 9.0, 0.0, 0.4, w.y * 9.0);
      color = vec3(0.5, 0.52, 0.52) * (1.0 - 0.5 * slats);
      open = 0.0;
    }

    if (vEdge.y > 2.0) {
      // 1층: 기둥 사이로 불 켜진 유리 로비
      float glassTop = vEdge.y - 0.7;
      float t = p.y / glassTop;
      vec3 hall = mix(vec3(0.02, 0.025, 0.035), vec3(0.62, 0.38, 0.18), exp(-pow((t - 0.78) / 0.35, 2.0)) * 0.75);
      hall *= 1.0 - 0.6 * max(stripes(cell.x * 2.0, 0.48, 0.52, w.x * 2.0), within(t, 0.68, 0.71, pixel.y / glassTop));
      float groups = max(floor(bays / 3.0 + 0.5), 1.0);
      float group = cell.x / bays * groups;
      hall = mix(vCorner, hall, stripes(group, 0.06, 0.94, w.x / bays * groups));
      float lobby = 1.0 - smoothstep(vEdge.y - pixel.y, vEdge.y, p.y);
      color = mix(color, mix(hall, vTrim, smoothstep(glassTop - pixel.y, glassTop, p.y)), lobby);
      open *= 1.0 - lobby;
    }
    float band = smoothstep(eaves - pixel.y, eaves, p.y);
    color = mix(color, vTrim, band);
    float side = 1.0 - within(p.x, pier, width - pier, pixel.x);
    color = mix(color, vCorner * (1.0 - 0.3 * stripes(p.y / 1.65, 0.0, 0.02, pixel.y / 1.65)), side);
    facadeGlow *= open * (1.0 - band) * (1.0 - side);
    return color;
  }`;

/** 상자에 층과 창문, 불 켜진 방, 로비, 옥상 테두리를 그리는 재질. facadeGeometry와 함께 쓴다. */
export function facadeMaterial(): THREE.Material {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gridFade = gridFade;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 facadeGrid;
        attribute vec4 facadeEdge;
        attribute vec4 facadeWindow;
        attribute vec3 facadeCorner;
        attribute vec3 facadeTrim;
        attribute vec3 facadeGlass;
        attribute vec3 facadeRoof;
        ${VARYINGS}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBoxSize = vec3(
          length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)
        );
        vBox = (position + 0.5) * vBoxSize;
        vBoxNormal = normal;
        vSeed = mod(floor(instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3), 211.0);
        vGrid = facadeGrid;
        vEdge = facadeEdge;
        vWindow = facadeWindow;
        vCorner = facadeCorner;
        vTrim = facadeTrim;
        vGlass = facadeGlass;
        vRoof = facadeRoof;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${VARYINGS}`)
      .replace('void main() {', `${PATTERN}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vGrid.w > 0.5) {
          vec3 face = abs(vBoxNormal);
          if (face.y > 0.5) diffuseColor.rgb = roofColor(vBoxSize.xz, vBox.xz);
          else if (face.z > 0.5) diffuseColor.rgb = wallColor(diffuseColor.rgb, vBoxSize.x, vGrid.x, vBox.xy);
          else diffuseColor.rgb = wallColor(diffuseColor.rgb, vBoxSize.z, vGrid.y, vBox.zy);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.62, 0.26) * facadeGlow;`,
      );
  };
  return material;
}
