/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Where the dev server forwards /api and /health. The backend's default PORT is 4000.
  const target = env.API_PROXY_TARGET || 'http://localhost:4000';

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      // The backend's CORS_ORIGIN defaults to http://localhost:5173, so keep the dev server on that port
      // (it matters when VITE_API_URL points straight at http://localhost:4000 instead of the proxy).
      port: 5173,
      strictPort: true,
      proxy: {
        // Same-origin in the browser: cookies (refresh_token, guest_session_id) are first-party and
        // no CORS preflight is needed. The backend still sees and echoes x-request-id.
        '/api': { target, changeOrigin: false, xfwd: true },
        '/health': { target, changeOrigin: false },
      },
    },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
