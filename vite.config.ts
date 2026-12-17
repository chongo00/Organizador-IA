import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// La ventana de la app (React). Electron la carga desde dist/index.html.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
