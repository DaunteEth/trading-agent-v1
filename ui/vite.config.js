import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  root: __dirname,
  plugins: [
    react(),
    tsconfigPaths(), // Reads path mappings from tsconfig.json
  ],
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 8080,
    strictPort: true,
    open: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'convex/browser': path.resolve(__dirname, '../node_modules/convex/dist/esm/browser/index.js'),
      '@convex': path.resolve(__dirname, '../convex'),
    },
  },
  optimizeDeps: {
    include: ['convex/browser'],
  },
});
