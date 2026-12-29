import type { ChunkStreamer } from '../physics/chunkStreamer';
import type { Player, PlayerInput } from '../physics/player';
import { vec3, type Vec3 } from '../physics/vec3';
import { isRamp, type Scene } from '../world/shapes';
import { CourseRun } from './courseRun';

/** 부활할 때 옥상 가장자리에서 떨어뜨리는 거리 */
const EDGE_MARGIN = 1.5;
/** 도로가 없는 곳으로 떨어졌을 때 부활하는 높이 */
const FALL_LIMIT = -20;

const clampInto = (value: number, center: number, size: number): number => {
  const reach = Math.max(0, size / 2 - EDGE_MARGIN);
  return Math.min(center + reach, Math.max(center - reach, value));
};

/** 한 장면의 게임 규칙: 추락 부활, 재시작, 기록 */
export class Session {
  readonly run: CourseRun | null;
  private safeSpot: Vec3;

  constructor(
    private readonly scene: Scene,
    private readonly player: Player,
    private readonly streamer?: ChunkStreamer,
  ) {
    this.run = scene.course ? new CourseRun(scene.course) : null;
    this.safeSpot = scene.spawn;
    this.streamer?.update(player.position);
  }

  step(input: PlayerInput, dt: number): void {
    this.streamer?.update(this.player.position);
    this.player.step(input, dt);
    this.rememberSafeSpot();
    if (this.hasFallen()) this.player.teleport(this.safeSpot);
    this.run?.update(this.player.position, dt);
  }

  /** 도전 시작점으로 돌아간다. */
  restart(): void {
    this.player.teleport(this.scene.spawn);
    this.safeSpot = this.scene.spawn;
    this.run?.reset();
  }

  private hasFallen(): boolean {
    const ground = this.player.ground;
    const onRoad = ground !== null && !isRamp(ground) && ground.road === true;
    return onRoad || this.player.position.y < FALL_LIMIT;
  }

  private rememberSafeSpot(): void {
    const ground = this.player.ground;
    if (!ground || isRamp(ground) || ground.road) return;
    const { base, size } = ground;
    const { x, z } = this.player.position;
    this.safeSpot = vec3(
      clampInto(x, base.x, size.x),
      base.y + size.y + 0.05,
      clampInto(z, base.z, size.z),
    );
  }
}
