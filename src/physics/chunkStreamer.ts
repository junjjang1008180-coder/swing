import { config } from '../config';
import { distanceToChunk, type Chunk } from '../world/chunks';
import type { CollisionWorld } from './collisionWorld';
import type { Vec3 } from './vec3';

/** 플레이어 주변 청크의 충돌체만 만들어 두고, 멀어지면 없앤다. */
export class ChunkStreamer {
  /** 만들어 둔 청크와 그 충돌체를 없애는 함수 */
  private readonly loaded = new Map<Chunk, () => void>();

  constructor(
    private readonly world: CollisionWorld,
    private readonly chunks: readonly Chunk[],
  ) {}

  isLoaded(chunk: Chunk): boolean {
    return this.loaded.has(chunk);
  }

  /**
   * 물리 한 걸음 전에 부른다. 화면이 끊기지 않게 가까운 것부터 한 번에 하나씩 넣고 뺀다.
   * 순간이동한 직후처럼 발밑이 비어 있으면 그 자리에서 모두 넣는다.
   */
  update(position: Vec3): void {
    const { margin, keep, immediate } = config.streaming;
    const loadDistance = config.rope.maxLength + margin;
    let nearest: Chunk | null = null;
    let nearestDistance = loadDistance;
    let farthest: Chunk | null = null;
    let farthestDistance = loadDistance + keep;
    let changed = false;

    for (const chunk of this.chunks) {
      const distance = distanceToChunk(position, chunk);
      if (this.loaded.has(chunk)) {
        if (distance > farthestDistance) {
          farthest = chunk;
          farthestDistance = distance;
        }
      } else if (distance <= immediate) {
        this.load(chunk);
        changed = true;
      } else if (distance < nearestDistance) {
        nearest = chunk;
        nearestDistance = distance;
      }
    }

    if (!changed && nearest) {
      this.load(nearest);
      changed = true;
    } else if (!changed && farthest) {
      this.loaded.get(farthest)!();
      this.loaded.delete(farthest);
      changed = true;
    }
    if (changed) this.world.refresh();
  }

  private load(chunk: Chunk): void {
    this.loaded.set(chunk, this.world.add(chunk.shapes));
  }
}
