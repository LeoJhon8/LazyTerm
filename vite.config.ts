import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// https://vite.dev/config/
export default defineConfig(({ mode, command, isPreview }) => ({
  define: mode === 'prototype' ? {
    'import.meta.env.PROTOTYPE_REVIEW': command === 'serve' && !isPreview,
  } : {},
  // Scan the local manifest too so a first visit to a lazy preview doesn't
  // trigger a dependency reload after its one-shot preset has been consumed.
  optimizeDeps: mode === 'prototype' && command === 'serve' && !isPreview
    ? { entries: ['src/prototype/main.tsx', 'src/prototype/review/candidates.ts'] }
    : undefined,
  base: './',
  server: process.env.TAURI_ENV_PLATFORM === 'ios' && process.env.TAURI_DEV_HOST
    ? { host: process.env.TAURI_DEV_HOST, strictPort: true }
    : undefined,
  plugins: [
    ...(mode === 'prototype' ? [{
      name: 'lazyterm-prototype-entry',
      transformIndexHtml: {
        order: 'pre' as const,
        handler: (html: string) => html.replace('/src/main.tsx', '/src/prototype/main.tsx'),
      },
    }] : []),
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
    nodePolyfills(),
  ],
  resolve: {
    alias: {
      ...(mode === 'prototype' ? {
        '@/lib/platform': path.resolve(__dirname, 'src/prototype/review/device-platform.ts'),
        '@tauri-apps/api/window': path.resolve(__dirname, 'src/prototype/review/device-window.ts'),
        '@/components/settings/AboutSettings': path.resolve(__dirname, 'src/prototype/AboutSettings.tsx'),
        '@/services/backgroundImage': path.resolve(__dirname, 'src/prototype/background.ts'),
        '@/connectors/ConnectorFactory': path.resolve(__dirname, 'src/prototype/ConnectorFactory.ts'),
        '@/services/appStorage': path.resolve(__dirname, 'src/prototype/storage.ts'),
        '@/services/tauri': path.resolve(__dirname, 'src/prototype/tauri.ts'),
        '@/services/gitService': path.resolve(__dirname, 'src/prototype/unavailable.ts'),
        '@/services/systemNotificationService': path.resolve(__dirname, 'src/prototype/systemNotifications.ts'),
        '@/hooks/useUpdateNotification': path.resolve(__dirname, 'src/prototype/updateNotification.ts'),
        '@/components/layout/SftpSidebar': path.resolve(__dirname, 'src/prototype/SftpSidebar.tsx'),
        '@tauri-apps/plugin-fs': path.resolve(__dirname, 'src/prototype/unavailable.ts'),
        '@tauri-apps/plugin-dialog': path.resolve(__dirname, 'src/prototype/unavailable.ts'),
        '@tauri-apps/plugin-http': path.resolve(__dirname, 'src/prototype/unavailable.ts'),
        '@tauri-apps/plugin-opener': path.resolve(__dirname, 'src/prototype/unavailable.ts'),
      } : {}),
      // 使用 path.resolve 确保路径正确
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: { outDir: mode === 'prototype' ? 'dist-prototype' : 'dist' },
}))
