import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Reusable component build (dist-lib/). Peer libraries stay external.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'dist-lib',
    lib: {
      entry: 'src/pack-reveal/index.ts',
      formats: ['es'],
      fileName: 'pack-reveal',
      cssFileName: 'pack-reveal',
    },
    rollupOptions: { external: ['react', 'react-dom', 'react/jsx-runtime', 'gsap', 'three'] },
  },
});
