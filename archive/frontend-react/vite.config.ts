import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local dev: proxies match the nginx routes used in production.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8081',
      '/auth': 'http://localhost:8080',
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});
