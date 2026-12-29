import { defineConfig } from 'vitest/config';

// tests/modelFiles.test.ts가 public/models/의 GLB 내용을 읽을 수 있게 한다.
export default defineConfig({ assetsInclude: ['**/*.glb'] });
