/**
 * 화면을 그리는 시간을 잰다. 개발 서버를 켠 뒤 브라우저 콘솔에서 쓴다.
 *   const { bench, qualities } = await import('/tools/bench.js'); await bench()
 * 도시의 옥상마다 여덟 방향을 그려 보고, GPU가 끝날 때까지 기다린 시간을 적는다.
 * 창 크기와 상관없이 항상 같은 크기(M1 Pro 맥북의 전체 화면)로 그린다.
 */
import { config } from '/src/config.ts';
import { View } from '/src/render/view.ts';
import { city } from '/src/world/city.ts';
import { splitIntoChunks } from '/src/world/chunks.ts';

const round = (value) => Math.round(value * 100) / 100;
const at = (sorted, share) => round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]);
const summary = (times) => {
  const sorted = [...times].sort((a, b) => a - b);
  return { median: at(sorted, 0.5), p95: at(sorted, 0.95), p99: at(sorted, 0.99), max: at(sorted, 1) };
};

export async function setup({ width = 3600, height = 2338, prepare } = {}) {
  window.requestAnimationFrame = () => 0;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;z-index:9;width:100vw;height:100vh';
  document.body.append(canvas);
  const view = new View(canvas, city, splitIntoChunks(city.shapes));
  const started = performance.now();
  await view.loadModels();
  const loadMs = round(performance.now() - started);
  await prepare?.(view);
  const { renderer, camera } = view;
  const resize = (w, h) => {
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  };
  resize(width, height);
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const draw = ({ x, y, z, yaw, pitch = -0.1 }) =>
    view.render(
      {
        camera: { x, y, z }, yaw, pitch, thirdPerson: false, feet: { x, y: y - 1.65, z },
        velocity: { x: 0, y: 0, z: 0 }, grounded: true, wallNormal: null, ropes: { left: null, right: null },
      },
      0.016,
    );
  /** CPU가 그리기 명령을 만드는 시간과, GPU까지 끝나는 시간 */
  const time = (spot) => {
    finish();
    const start = performance.now();
    draw(spot);
    const cpu = performance.now() - start;
    finish();
    return { cpu, total: performance.now() - start };
  };
  const steady = (spot, count = 30) => {
    for (let i = 0; i < 5; i++) time(spot);
    return at(Array.from({ length: count }, () => time(spot).total).sort((a, b) => a - b), 0.5);
  };
  return { view, renderer, gl, draw, finish, time, steady, resize, loadMs };
}

/** 청크마다 가장 높은 옥상과 가장 낮은 옥상에 선 눈높이 */
function spots() {
  const found = [];
  for (const { shapes } of splitIntoChunks(city.shapes)) {
    const roofs = shapes.filter((s) => s.size && !s.road && s.look && s.look !== 'hidden');
    if (roofs.length === 0) continue;
    const top = (s) => s.base.y + s.size.y;
    roofs.sort((a, b) => top(a) - top(b));
    for (const roof of new Set([roofs[0], roofs.at(-1)])) {
      for (let i = 0; i < 8; i++) {
        found.push({ x: roof.base.x, y: top(roof) + 1.65, z: roof.base.z, yaw: (i * Math.PI) / 4, look: roof.look });
      }
    }
  }
  return found;
}

/** 도시를 가로질러 날아가며 한 장면씩 잰다. */
const crossing = (tool, from, to) => {
  const yaw = Math.atan2(from.x - to.x, from.z - to.z);
  const frames = 1200;
  return Array.from({ length: frames }, (_, i) => {
    const k = i / (frames - 1);
    return tool.time({ x: from.x + (to.x - from.x) * k, y: 45, z: from.z + (to.z - from.z) * k, yaw }).total;
  });
};

export async function bench(options) {
  const tool = await setup(options);
  const { view, time, steady } = tool;
  // 첫 방문: 아직 한 번도 그리지 않은 모델을 만나는 순간이 드러난다.
  time({ x: -200, y: 12, z: 260, yaw: 0 });
  const paths = [
    [{ x: -480, z: 480 }, { x: 480, z: -480 }],
    [{ x: -480, z: -480 }, { x: 480, z: 480 }],
  ];
  const first = summary(paths.flatMap(([a, b]) => crossing(tool, a, b)));
  const again = summary(paths.flatMap(([a, b]) => crossing(tool, a, b)));
  const all = spots();
  const measured = all.map((spot) => {
    time(spot);
    const { cpu, total } = time(spot);
    return { spot, cpu, total, calls: view.drawCalls, triangles: view.renderer.info.render.triangles };
  });
  measured.sort((a, b) => b.total - a.total);
  const heaviest = measured.slice(0, 5).map(({ spot, calls, triangles, cpu }) => ({
    spot, calls, triangles, cpu: round(cpu), steady: steady(spot),
  })).sort((a, b) => b.steady - a.steady);
  return {
    loadMs: tool.loadMs, first, again, everywhere: summary(measured.map((m) => m.total)),
    cpu: summary(measured.map((m) => m.cpu)), heaviest, memory: { ...view.renderer.info.memory }, tool,
  };
}

/** 품질마다 M1 Pro 맥북의 전체 화면에서 같은 자리를 그린다. */
export function qualities(tool, spot) {
  return Object.fromEntries(
    Object.entries(config.quality).map(([name, { maxPixelRatio }]) => {
      config.options.quality = name;
      tool.time(spot);
      tool.resize(1800 * maxPixelRatio, 1169 * maxPixelRatio);
      const ms = tool.steady(spot);
      return [name, { ms, calls: tool.view.drawCalls, triangles: tool.renderer.info.render.triangles }];
    }),
  );
}
