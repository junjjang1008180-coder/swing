interface PointerLockHandlers {
  onMove: (dx: number, dy: number) => void;
  onChange: (locked: boolean) => void;
  onError: () => void;
}

/** 클릭하면 포인터를 잠그고, 잠긴 동안의 마우스 이동을 전달한다. */
export function setupPointerLock(target: HTMLElement, handlers: PointerLockHandlers): void {
  const isLocked = () => document.pointerLockElement === target;

  target.addEventListener('click', async () => {
    if (isLocked()) return;
    try {
      await target.requestPointerLock();
    } catch {
      // Esc 직후에는 브라우저가 잠금을 잠시 거부한다.
      handlers.onError();
    }
  });
  document.addEventListener('pointerlockchange', () => handlers.onChange(isLocked()));
  document.addEventListener('mousemove', (e) => {
    if (isLocked()) handlers.onMove(e.movementX, e.movementY);
  });
  window.addEventListener('blur', () => {
    if (isLocked()) document.exitPointerLock();
  });
  target.addEventListener('contextmenu', (e) => e.preventDefault());
}
