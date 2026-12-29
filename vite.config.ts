import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Standalone demo page. `base: './'` lets dist/ be hosted from any folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 },
});
