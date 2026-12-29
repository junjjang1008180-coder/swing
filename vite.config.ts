import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 어느 주소 아래에 올려도 열리게 한다.
  base: './',
  // tests/modelFiles.test.ts가 GLB 내용을 읽을 수 있게 한다.
  assetsInclude: ['**/*.glb'],
});
