import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { metodivizUpdaterPlugin } from './scripts/updaterMiddleware.mjs';

const pkgRaw = fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8');
const pkg = JSON.parse(pkgRaw);

export default defineConfig({
  plugins: [react(), metodivizUpdaterPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version ?? '0.6.0'),
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          three: ['three'],
          katex: ['katex'],
          mathlive: ['mathlive'],
        },
      },
    },
  },
});
