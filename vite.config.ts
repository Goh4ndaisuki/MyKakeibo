import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Worker から配信するのでルート（/）基準。API（/api/*）と同じ場所に置く
  base: '/',
  server: {
    // npm run dev のとき、API は wrangler dev（npm run dev:api）へ転送
    proxy: { '/api': 'http://localhost:8787' }
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate', // 新しいバージョンを公開すると自動で入れ替わる（キャッシュ番号の手動更新は不要）
      // Cloudflare Access の保護下で manifest を読めるよう、ログイン情報（Cookie）付きで取得する
      useCredentials: true,
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: '家計簿',
        short_name: '家計簿',
        description: 'シンプルな個人用家計簿',
        lang: 'ja',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f6fb',
        theme_color: '#f3f6fb',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico}'],
        // API はキャッシュせず、必ずサーバーへ（ログインし直し用の /api/login も含む）
        navigateFallbackDenylist: [/^\/api\//]
      }
    })
  ]
});
