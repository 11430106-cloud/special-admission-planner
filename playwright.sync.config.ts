import { defineConfig } from '@playwright/test';

// 先執行 npx supabase start
const outDir = '.verification-tmp/sync-dist';
const url = 'http://127.0.0.1:4174/special-admission-planner/';

export default defineConfig({
  testDir: './e2e-sync',
  timeout: 60000,
  workers: 1,
  reporter: 'list',
  outputDir: '.verification-tmp/sync-results',
  use: {
    baseURL: url,
    viewport: { width: 1280, height: 900 },
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    },
  },
  webServer: {
    command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --host 127.0.0.1 --port 4174 --strictPort`,
    url,
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_GOOGLE_CLIENT_ID: 'test-client',
      // Supabase CLI 的本機預設金鑰，每台電腦都一樣
      VITE_SUPABASE_PUBLISHABLE_KEY:
        'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
    },
  },
});
