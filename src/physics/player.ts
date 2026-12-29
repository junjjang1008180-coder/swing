import { config } from '../config';
import { isRamp, type Shape } from '../world/shapes';
import {
  airAccelerate,
  airSteer,
  applyDrag,
  applyFriction,
  groundAccelerate,
  wishDirection,
} from './acceleration';
import type { CapsuleCollider, SweepHit } from './collisionWorld';
import { deflect, hardestWall, roundCorner } from './impact';
import { findHook, type Hand, type SurfaceRaycaster } from './hookAim';
import { reelRopes, Rope, solveRopes } from './rope';
import { slideMove } from './slideMove';
import { WallRun } from './wallRun';
import { SurfAssist } from './surfAssist';
import {
  addScaled,
  dot,
  horizontalSpeed,
  length,
  lerpVec3,
  normalize,
  projectOnPlane,
  scale,
  vec3,
  type Vec3,
} from './vec3';

export interface PlayerInput {
  /** 앞 +1, 뒤 -1 */
  forward: number;
  /** 오른쪽 +1, 왼쪽 -1 */
  right: number;
  yaw: number;
  /** 이번 스텝에 점프 키를 새로 눌렀는지 */
  jumpPressed: boolean;
  jumpHeld: boolean;
  /** 갈고리를 조준하는 시선 */
  aim: { yaw: number; pitch: number };
  /** 갈고리 버튼을 누르고 있는지 */
  hooks: Record<Hand, boolean>;
  reel: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = {
  forward: 0,
  right: 0,
  yaw: 0,
  jumpPressed: false,
  jumpHeld: false,
  aim: { yaw: 0, pitch: 0 },
  hooks: { left: false, right: false },
  reel: false,
};

export interface BhopResult {
  /** 몇 번째 성공인지. 새 성공을 구별하는 데 쓴다. */
  count: number;
  /** 지난 점프 때보다 얻은 수평 속도(m/s) */
  gain: number;
}

type PlayerConfig = typeof config.player;

/** 시선이 도는 빠르기를 재는 시간(초). 화면보다 물리가 촘촘해도 고르게 잰다. */
const YAW_SMOOTHING = 0.05;

const HANDS: readonly Hand[] = ['left', 'right'];

const UP = vec3(0, 1, 0);
const cosDeg = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** 플레이어의 이동 상태. 위치는 발바닥 기준이다. */
export class Player {
  velocity: Vec3 = vec3(0, 0, 0);
  grounded = false;
  /** 밟고 있는 도형. 모서리에 걸쳤거나 공중이면 null. */
  ground: Shape | null = null;
  lastBhop: BhopResult | null = null;
  /** 지금까지 한 더블점프 횟수 */
  doubleJumps = 0;
  readonly ropes: Record<Hand, Rope | null> = { left: null, right: null };

  /** 밟고 있는 면. grounded일 때만 의미가 있다. */
  private groundNormal: Vec3 = UP;
  /** 달리고 있는 벽의 바깥쪽 법선. 벽을 달리지 않으면 null. */
  wallNormal: Vec3 | null = null;
  private readonly wallRun: WallRun;
  private readonly surfAssist = new SurfAssist(config.surf);
  private previous: Vec3;
  private current: Vec3;
  private ticksOnGround = Infinity;
  private ticksSinceJumpPress = Infinity;
  private lastJumpSpeed: number | null = null;
  private canDoubleJump = true;
  /** 시선을 왼쪽으로 돌리는 빠르기(라디안/초)를 부드럽게 만든 값 */
  private yawRate = 0;
  private ticksSinceWallJump = Infinity;
  /** 다시 나타나 떨어지는 중인지. 착지하거나 뛰거나 로프를 걸 때까지 옆으로 밀지 않아 옥상에 내려앉게 한다. */
  private dropping = false;
  /** 마지막으로 탄 경사면의 바깥쪽 법선. 땅을 밟거나 로프를 걸면 잊는다. */
  private lastRamp: Vec3 | null = null;
  private lastYaw: number | null = null;
  /** 세게 착지해 곧 잃을 수평 속도 */
  private landingLoss = 0;
  /** 이번 스텝에서 부딪히기 전의 속도 */
  private arrival: Vec3 = vec3(0, 0, 0);
  private ticksSinceWallHit = Infinity;
  /** 모서리를 넘으며 순간적으로 옮겨진 거리. 화면은 이만큼 뒤에서 부드럽게 따라온다. */
  private lag: Vec3 = vec3(0, 0, 0);
  private previousLag: Vec3 = vec3(0, 0, 0);
  private readonly ticksHooking: Record<Hand, number> = { left: 0, right: 0 };

  constructor(
    private readonly collider: CapsuleCollider & SurfaceRaycaster,
    private readonly settings: PlayerConfig,
    private readonly options: { autoJump: boolean },
    spawn: Vec3,
    private readonly ropeSettings: typeof config.rope = config.rope,
  ) {
    this.wallRun = new WallRun(config.wall);
    this.previous = { ...spawn };
    this.current = { ...spawn };
  }

  get position(): Vec3 {
    return this.current;
  }

  interpolatedPosition(alpha: number): Vec3 {
    return addScaled(
      lerpVec3(this.previous, this.current, alpha),
      lerpVec3(this.previousLag, this.lag, alpha),
      -1,
    );
  }

  step(input: PlayerInput, dt: number): void {
    const s = this.settings;
    const windowTicks = Math.round(s.bhopWindow / dt);
    const wishDir = wishDirection(input.forward, input.right, input.yaw);

    this.previous = this.current;
    this.previousLag = this.lag;
    this.lag = scale(this.lag, Math.exp(-config.impact.cornerSmoothing * dt));
    this.updateHooks(input, dt);
    this.trackYaw(input.yaw, dt);
    this.ticksSinceWallJump++;
    this.ticksSinceJumpPress = input.jumpPressed ? 0 : this.ticksSinceJumpPress + 1;

    if (this.grounded) {
      const wantsJump =
        this.ticksSinceJumpPress <= windowTicks || (this.options.autoJump && input.jumpHeld);
      if (wantsJump) {
        this.jump(windowTicks);
      } else {
        this.moveOnGround(wishDir, windowTicks, dt);
        this.ticksOnGround++;
      }
    }

    // 점프한 스텝에는 다시 바닥에 붙이지 않는다.
    const airborne = !this.grounded;
    if (airborne) {
      if (this.ticksSinceJumpPress <= windowTicks) this.jumpInAir(dt);
      if (this.wallRun.running) {
        this.velocity = this.wallRun.accelerate(this.velocity, s.runSpeed, s.groundAccel, dt);
      } else if (wishDir && !this.isPressingRamp(wishDir)) {
        // 앞 키를 함께 누르고 있어도, 시선을 돌리는 동안에는 옆 키만 누른 것처럼 버니합 가속을 준다.
        const strafing = this.isStrafing(input) && wishDirection(0, input.right, input.yaw);
        this.velocity = airAccelerate(
          this.velocity,
          strafing || wishDir,
          s.runSpeed,
          s.airSpeedCap,
          s.airAccel,
          dt,
        );
        if (this.canSteer(input, wishDir, dt)) {
          this.velocity = airSteer(
            this.velocity,
            wishDir,
            { turn: s.airTurn, push: s.airPush, pushSpeed: s.runSpeed },
            dt,
          );
        }
      }
    }
    const gravity = this.wallRun.running ? config.wall.gravity : s.gravity;
    const energy = this.energyAt(this.current);
    if (airborne) {
      // 매달려 흔들리거나 면을 타는 동안에는 저항을 빼, 그네의 높이와 서핑의 속도를 지킨다.
      if (!this.surfing && !this.wallRun.running && !this.activeRopes().some((rope) => rope.taut)) {
        this.velocity = applyDrag(
          this.velocity,
          { forward: this.isAgainstWall() ? 0 : s.dragForward, from: s.dragFromSpeed, fall: s.dragFall },
          dt,
        );
      }
      // 중력을 이동 앞뒤로 반씩 나눠 적용해 점프 높이를 정확하게 한다.
      this.velocity.y -= (gravity * dt) / 2;
    }
    this.limitSpeed();

    const halfHeight = s.capsuleHeight / 2;
    const start = addScaled(this.current, UP, halfHeight);
    this.arrival = this.velocity;
    const moved = slideMove(this.collider, start, this.velocity, dt, s.skin);
    this.velocity = { ...moved.velocity };
    if (airborne) this.velocity.y -= (gravity * dt) / 2;

    const ropes = this.activeRopes();
    const wasTaut = ropes.some((rope) => rope.taut);
    if (ropes.length > 0) {
      const give = input.reel ? undefined : this.ropeSettings;
      const solved = solveRopes(this.collider, start, moved.center, this.velocity, ropes, dt, s.skin, give);
      moved.center = solved.center;
      this.velocity = solved.velocity;
    }
    const taut = ropes.some((rope) => rope.taut);
    if (airborne && taut && !input.reel) {
      const steady = wasTaut && ropes.length === 1 && moved.contacts.length === 0;
      this.keepEnergy(energy, addScaled(moved.center, UP, -halfHeight), steady);
    }

    const rounded = this.hitObstacles(moved.center, moved.contacts, dt);
    const center = this.findGround(rounded ?? moved.center, rounded ? [] : moved.contacts, taut);
    this.current = addScaled(center, UP, -halfHeight);
    this.velocity = this.wallRun.update(
      this.velocity,
      [
        ...this.probe(center, this.wallRun.running?.normal ?? null, config.wall.stickDistance),
        ...moved.contacts,
      ],
      { wishDir, grounded: this.grounded, roped: ropes.length > 0 },
      dt,
    );
    this.wallNormal = this.wallRun.running?.normal ?? null;
    if (this.grounded || ropes.length > 0) {
      this.surfAssist.reset();
    } else {
      const contacts = [
        ...this.probe(center, this.surfAssist.riding, config.surf.stickDistance),
        ...moved.contacts,
      ];
      this.velocity = this.surfAssist.update(this.velocity, contacts, { wishDir, gravity }, dt);
    }
    if (this.grounded || ropes.length > 0) {
      this.lastRamp = null;
      this.dropping = false;
    }
    this.lastRamp = this.surfAssist.riding ?? this.lastRamp;
    this.limitSpeed();
  }

  /** 벽에 붙어 미끄러지는 중인지 */
  private isAgainstWall(): boolean {
    const center = addScaled(this.current, UP, this.settings.capsuleHeight / 2);
    return this.probe(center, this.wallRun.touchedNormal, config.wall.stickDistance).length > 0;
  }

  /** 서핑 경사나 벽면 경사를 타고 있는지 */
  get surfing(): boolean {
    return this.surfAssist.riding !== null;
  }

  /** 멈춘 상태로 옮긴다. 누르고 있던 갈고리는 다시 눌러야 걸린다. */
  teleport(position: Vec3): void {
    this.previous = { ...position };
    this.current = { ...position };
    this.velocity = vec3(0, 0, 0);
    this.grounded = false;
    this.ground = null;
    this.ticksOnGround = Infinity;
    this.ticksSinceJumpPress = Infinity;
    this.lastJumpSpeed = null;
    this.canDoubleJump = true;
    this.landingLoss = 0;
    this.lastYaw = null;
    this.lastRamp = null;
    this.ticksSinceWallJump = Infinity;
    this.dropping = true;
    this.ticksSinceWallHit = Infinity;
    this.lag = vec3(0, 0, 0);
    this.previousLag = this.lag;
    this.wallRun.reset();
    this.surfAssist.reset();
    this.wallNormal = null;
    for (const hand of HANDS) {
      this.ropes[hand] = null;
      this.ticksHooking[hand] = Infinity;
    }
  }

  /**
   * 벽이나 모서리에 부딪혔을 때 속도가 한 번에 사라지지 않게 한다.
   * 모서리는 둥글게 넘어가 새 위치를 돌려주고, 벽에서는 속도의 일부를 벽을 따라 돌린다.
   */
  private hitObstacles(center: Vec3, contacts: readonly SweepHit[], dt: number): Vec3 | null {
    const s = config.impact;
    this.ticksSinceWallHit++;
    if (contacts.length === 0) return null;
    const { arrival } = this;
    const rounded = roundCorner(this.collider, center, arrival, contacts, this.settings, s);
    if (rounded) {
      this.velocity = vec3(arrival.x * s.cornerKeep, Math.max(0, arrival.y), arrival.z * s.cornerKeep);
      this.lag = addScaled(this.lag, addScaled(rounded, center, -1), 1);
      // 이전 위치도 함께 옮겨, 화면에서는 뒤처진 거리만 줄어들게 한다.
      this.previous = addScaled(this.previous, addScaled(rounded, center, -1), 1);
      this.previousLag = this.lag;
      return rounded;
    }
    const wall = this.grounded ? null : hardestWall(arrival, contacts);
    if (wall && wall.into >= s.wallMinSpeed) {
      if (this.ticksSinceWallHit * dt >= s.cooldown) this.velocity = deflect(this.velocity, arrival, wall, s);
      this.ticksSinceWallHit = 0;
    }
    return null;
  }

  private canSteer(input: PlayerInput, wishDir: Vec3, dt: number): boolean {
    if (this.dropping || this.ticksSinceWallJump < config.wall.noSteerTime / dt) return false;
    return !this.surfing && !this.isStrafing(input) && !this.isLeaningOnWall(wishDir);
  }

  private trackYaw(yaw: number, dt: number): void {
    const turned = yaw - (this.lastYaw ?? yaw);
    this.lastYaw = yaw;
    const rate = Math.atan2(Math.sin(turned), Math.cos(turned)) / dt;
    this.yawRate += (rate - this.yawRate) * (1 - Math.exp(-dt / YAW_SMOOTHING));
  }

  /** 타고 있는 경사면 쪽으로 누르고 있는지. 면을 타고 올라가 꼭대기를 넘지 않게, 이때는 경사 도움만 받는다. */
  private isPressingRamp(wishDir: Vec3): boolean {
    const { riding } = this.surfAssist;
    return riding !== null && dot(wishDir, riding) < 0;
  }

  /** 옆 키를 누른 채 같은 쪽으로 시선을 돌리는 중인지. 이때는 버니합 가속에 끼어들지 않는다. */
  private isStrafing({ forward, right }: PlayerInput): boolean {
    const least = (this.settings.strafeYawRateDeg * Math.PI) / 180;
    return forward >= 0 && right !== 0 && -Math.sign(right) * this.yawRate > least;
  }

  /**
   * 타려는 벽이나 경사면 쪽으로 누르고 있는지. 이때 방향을 틀면 면에 부딪혀 속도를 잃으므로 그대로 다가가게 둔다.
   * 방금 뛰어오른 경사면은 멀어져도 기억한다.
   */
  private isLeaningOnWall(wishDir: Vec3): boolean {
    if (this.lastRamp !== null && dot(wishDir, this.lastRamp) < 0) return true;
    const center = addScaled(this.current, UP, this.settings.capsuleHeight / 2);
    const hit = this.collider.sweep(center, scale(vec3(wishDir.x, -1, wishDir.z), config.wall.noSteerDistance));
    return hit !== null && !this.isWalkable(hit);
  }

  private activeRopes(): Rope[] {
    return HANDS.flatMap((hand) => this.ropes[hand] ?? []);
  }

  private updateHooks(input: PlayerInput, dt: number): void {
    const rope = this.ropeSettings;
    const center = addScaled(this.current, UP, this.settings.capsuleHeight / 2);
    for (const hand of HANDS) {
      if (!input.hooks[hand]) {
        this.ropes[hand] = null;
        this.ticksHooking[hand] = 0;
        continue;
      }
      const searching = this.ticksHooking[hand]++ <= Math.round(rope.hookBuffer / dt);
      if (!this.ropes[hand] && searching) {
        const eye = addScaled(this.current, UP, this.settings.eyeHeight);
        const target = findHook(this.collider, eye, input.aim.yaw, input.aim.pitch, hand, rope);
        if (target) {
          this.ropes[hand] = new Rope(target.point, center, rope.minLength);
          this.canDoubleJump = true;
        }
      }
    }
    reelRopes(this.activeRopes(), center, input.reel, rope, dt);
  }

  /** 단위 질량당 운동 에너지와 위치 에너지의 합 */
  private energyAt(position: Vec3): number {
    return dot(this.velocity, this.velocity) / 2 + this.settings.gravity * position.y;
  }

  /**
   * 원을 짧은 직선으로 나눠 도는 계산 때문에 생기는 에너지 오차를 바로잡는다.
   * 늘어난 에너지는 항상 없애고, 줄어든 에너지는 한 로프로 계속 흔들리는 중(steady)일 때만 되돌린다.
   */
  private keepEnergy(energy: number, position: Vec3, steady: boolean): void {
    const speed = length(this.velocity);
    if (speed < 1e-6) return;
    const target = Math.sqrt(Math.max(0, 2 * (energy - this.settings.gravity * position.y)));
    const most = steady ? 1.02 : 1;
    this.velocity = scale(this.velocity, Math.min(most, target / speed));
  }

  private moveOnGround(wishDir: Vec3 | null, windowTicks: number, dt: number): void {
    const s = this.settings;
    const normal = this.groundNormal;
    const along = wishDir && normalize(projectOnPlane(wishDir, normal));
    // 면의 법선은 수평으로 볼 때 내리막 쪽을 향한다.
    const downhill =
      wishDir !== null &&
      normal.y < cosDeg(s.downhillMinDeg) &&
      dot(wishDir, normalize(vec3(normal.x, 0, normal.z))) > 0.1;
    const slippery = downhill || (this.isOnLaunchRamp() && wishDir !== null);

    if (downhill) {
      const pull = projectOnPlane(vec3(0, -s.downhillGravity, 0), normal);
      this.velocity = addScaled(this.velocity, pull, dt);
    }
    if (!slippery && this.ticksOnGround >= windowTicks) {
      this.velocity = applyFriction(this.velocity, this.frictionFor(wishDir), s.stopSpeed, dt);
    }
    if (this.landingLoss > 0 && this.ticksOnGround >= windowTicks) {
      const speed = length(this.velocity);
      if (speed > 0) {
        const lost = Math.min(s.landingMaxLoss, this.landingLoss / speed);
        this.velocity = scale(this.velocity, 1 - lost);
      }
      this.landingLoss = 0;
    }
    if (along) {
      this.velocity = groundAccelerate(this.velocity, along, s.runSpeed, s.groundAccel, dt);
    }
  }

  /** 달리기보다 빠르면 미끄러지며 천천히 줄고, 뒤로 누르면 제대로 멈춘다. */
  private frictionFor(wishDir: Vec3 | null): number {
    const s = this.settings;
    if (length(this.velocity) <= s.runSpeed) return s.friction;
    if (!wishDir) return s.coastFriction;
    return dot(wishDir, this.velocity) < 0 ? s.friction : s.fastFriction;
  }

  private jump(windowTicks: number): void {
    const chained = this.ticksOnGround <= windowTicks;
    if (chained && this.lastJumpSpeed !== null) this.velocity = this.hopFaster(this.velocity);
    this.countBhop(chained);
    // 오르막에서 뛰면 올라가던 속도를 유지한 채 더한다.
    const rise = Math.max(0, this.velocity.y) + this.settings.jumpSpeed;
    this.velocity = vec3(this.velocity.x, rise, this.velocity.z);
    this.grounded = false;
    this.landingLoss = 0;
    this.ticksSinceJumpPress = Infinity;
  }

  /** 버니합에 성공하면 가던 방향으로 속도를 더한다. */
  private hopFaster(velocity: Vec3): Vec3 {
    const { hopGain, hopMaxSpeed } = this.settings;
    const speed = horizontalSpeed(velocity);
    // 제자리에서 뛸 때는 더하지 않는다.
    if (speed < 1 || speed >= hopMaxSpeed) return velocity;
    const faster = Math.min(speed + hopGain, hopMaxSpeed) / speed;
    return vec3(velocity.x * faster, velocity.y, velocity.z * faster);
  }

  /** 점프할 때의 속도를 기억하고, 버니합으로 이어졌으면 지난 점프와 비교한다. */
  private countBhop(chained: boolean): void {
    const speed = horizontalSpeed(this.velocity);
    if (chained && this.lastJumpSpeed !== null) {
      this.lastBhop = { count: (this.lastBhop?.count ?? 0) + 1, gain: speed - this.lastJumpSpeed };
    }
    this.lastJumpSpeed = speed;
  }

  /** 벽 점프, 경사면에서 뛰기, 더블점프 순서로 할 수 있는 것을 한다. */
  private jumpInAir(dt: number): void {
    const s = this.settings;
    if (this.wallRun.canJump(dt)) {
      this.velocity = this.wallRun.jump(this.velocity);
      this.ticksSinceWallJump = 0;
      this.lastJumpSpeed = horizontalSpeed(this.velocity);
      this.canDoubleJump = true;
    } else if (this.surfing) {
      this.countBhop(true);
      this.velocity = { ...this.velocity, y: Math.max(0, this.velocity.y) + s.jumpSpeed };
      this.surfAssist.reset();
      this.canDoubleJump = true;
    } else {
      const ready =
        this.canDoubleJump && this.activeRopes().length === 0 && this.velocity.y < s.doubleJumpSpeed;
      // 곧 착지한다면 버니합을 하려고 미리 누른 것이다.
      if (!ready || this.isAboutToLand()) return;
      this.velocity = { ...this.velocity, y: s.doubleJumpSpeed };
      this.lastJumpSpeed = horizontalSpeed(this.velocity);
      this.canDoubleJump = false;
      this.dropping = false;
      this.doubleJumps++;
    }
    this.ticksSinceJumpPress = Infinity;
  }

  /** 버니합 판정 시간 안에 걸을 수 있는 면에 닿을지 */
  private isAboutToLand(): boolean {
    const { bhopWindow, gravity, capsuleHeight } = this.settings;
    if (this.velocity.y >= 0) return false;
    const center = addScaled(this.current, UP, capsuleHeight / 2);
    const path = addScaled(scale(this.velocity, bhopWindow), UP, (-gravity * bhopWindow ** 2) / 2);
    const hit = this.collider.sweep(center, path);
    return hit !== null && this.isWalkable(hit);
  }

  /** 걸을 수 있는 면을 찾아 착지시키고, 바닥에서 skin만큼 띄운 위치를 돌려준다. */
  private findGround(center: Vec3, contacts: readonly SweepHit[], ropeTaut: boolean): Vec3 {
    const s = this.settings;
    const wasGrounded = this.grounded;
    const launching = this.isOnLaunchRamp();
    this.grounded = false;
    this.ground = null;

    // 이번 이동에서 부딪혀 올라탄 면이 있으면 그 면이 바닥이다.
    const steppedOn = contacts.findLast(
      (hit) => this.isWalkable(hit) && hit.onFace && Math.abs(dot(this.velocity, hit.normal)) < 0.01,
    );
    if (steppedOn) {
      this.standOn(steppedOn, wasGrounded);
      return center;
    }

    const speed = length(this.velocity);
    // 점프대 끝에서는 바닥에 붙이지 않고 그대로 날려 보낸다.
    const snapping = wasGrounded && !launching && !ropeTaut && speed <= s.groundSnapMaxSpeed;
    const reach = snapping ? s.groundSnap : s.groundProbe;
    const hit = this.collider.sweep(center, vec3(0, -reach, 0));
    if (!hit || !this.isWalkable(hit)) return center;

    const distance = hit.fraction * reach;
    if (snapping) {
      // 옥상 가장자리의 모서리로는 끌어내리지 않는다.
      if (distance > s.groundProbe && !hit.onFace) return center;
    } else if (dot(this.velocity, hit.normal) > 0.01) {
      return center;
    }

    this.standOn(hit, wasGrounded);
    if (snapping) this.velocity = scale(normalize(this.velocity), speed);
    // 팽팽한 로프에 매달려 있으면 로프 길이를 넘지 않도록 내리지 않는다.
    if (ropeTaut) return center;
    return addScaled(center, UP, -Math.max(0, distance - s.skin / hit.normal.y));
  }

  /** 면과 나란히 움직이면 이동 중에 부딪히지 않으므로, 타던 면이 계속 옆에 있는지 따로 살핀다. */
  private probe(center: Vec3, normal: Vec3 | null, distance: number): SweepHit[] {
    if (!normal) return [];
    const hit = this.collider.sweep(center, scale(normal, -distance));
    return hit ? [hit] : [];
  }

  private isOnLaunchRamp(): boolean {
    return this.ground !== null && isRamp(this.ground) && this.ground.ramp === 'launch';
  }

  private isWalkable(hit: SweepHit): boolean {
    return hit.normal.y >= cosDeg(this.settings.maxWalkableSlopeDeg);
  }

  private standOn(hit: SweepHit, wasGrounded: boolean): void {
    this.grounded = true;
    this.canDoubleJump = true;
    this.groundNormal = hit.onFace ? hit.normal : UP;
    if (!wasGrounded) {
      this.ticksOnGround = 0;
      const impact = -dot(this.arrival, this.groundNormal);
      this.landingLoss = Math.max(0, impact - this.settings.hardLanding) * this.settings.landingGrip;
    }
    this.ground = hit.onFace ? hit.shape : null;
    this.velocity = projectOnPlane(this.velocity, this.groundNormal);
  }

  private limitSpeed(): void {
    const speed = length(this.velocity);
    if (speed > this.settings.maxSpeed) {
      this.velocity = scale(this.velocity, this.settings.maxSpeed / speed);
    }
  }
}
