/** 마우스 이동량을 시선 각도(라디안)로 바꾼다. yaw 0은 -Z 방향. */
export class Look {
  yaw = 0;
  pitch = 0;
  private readonly maxPitch: number;

  constructor(
    private readonly sensitivity: number,
    maxPitchDeg: number,
  ) {
    this.maxPitch = (maxPitchDeg * Math.PI) / 180;
  }

  reset(): void {
    this.yaw = 0;
    this.pitch = 0;
  }

  move(dx: number, dy: number): void {
    this.yaw -= dx * this.sensitivity;
    this.pitch = Math.max(
      -this.maxPitch,
      Math.min(this.maxPitch, this.pitch - dy * this.sensitivity),
    );
  }
}
