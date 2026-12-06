import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// In development the API server runs on 4560 (npm run dev --prefix server).
const API = 'http://localhost:4560';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: {
    proxy: { '/api': API },
    // presets/cim.json sits at the repository root, shared with the Python renderer.
    fs: { allow: ['..'] },
  },
  test: { include: ['src/**/*.test.ts', 'src/**/*.test.jsx'], environment: 'node' },
});
