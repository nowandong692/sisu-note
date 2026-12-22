/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // 안드로이드 앱 빌드 (npm run build:app): 앱 안 주소(https://localhost/) 그대로 쓰고, 서비스 워커(오프라인 캐시)는 쓰지 않는다.
  // 앱에는 화면 파일이 이미 다 들어 있고, 업데이트는 플레이 스토어로 받기 때문이다.
  const app = mode === 'app';
  // GitHub Pages에서는 https://<user>.github.io/sisu-note/ 아래에 올라가므로 BASE_PATH로 경로를 맞춘다.
  const base = app ? '/' : (process.env.BASE_PATH ?? '/');

  return {
    base,
    build: {
      rollupOptions: {
        output: {
          // 광고·결제 코드는 안드로이드 앱에서만 불러온다. 웹 서비스 워커가 미리 받아 두지 않도록 이름을 따로 붙인다
          chunkFileNames: (chunk) =>
            chunk.moduleIds.some((id) => /node_modules[\\/](capacitor-plugin-cdv-purchase|@capacitor-community[\\/]admob)[\\/]/.test(id))
              ? 'assets/app-only-[name]-[hash].js'
              : 'assets/[name]-[hash].js',
        },
      },
    },
    plugins: [
      react(),
      VitePWA({
        disable: app,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: '국궁록',
          short_name: '국궁록',
          description: '국궁 시수를 순 단위로 기록하고 활·깍지별로 분석합니다.',
          lang: 'ko',
          theme_color: '#1A2130',
          background_color: '#F5F5F2',
          display: 'standalone',
          orientation: 'portrait',
          start_url: base,
          scope: base,
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          globIgnores: ['**/app-only-*'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
            },
          ],
        },
      }),
    ],
    test: {
      environment: 'node',
    },
  };
});
