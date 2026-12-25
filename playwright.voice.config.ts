import { defineConfig } from '@playwright/test';

// 先執行 npx supabase start

const outDir = '.verification-tmp/voice-dist';
const url = 'http://127.0.0.1:4175/special-admission-planner/';

const chrome = {
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
};

export default defineConfig({
  testDir: './e2e-voice',
  timeout: 30000,
  workers: 1,
  reporter: 'list',
  outputDir: '.verification-tmp/voice-results',
  use: {
    baseURL: url,
    timezoneId: 'Asia/Taipei',
  },
  projects: [
    { name: '電腦', use: { ...chrome, viewport: { width: 1280, height: 900 } } },
    {
      name: '手機',
      use: {
        ...chrome,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'Firefox',
      grep: /錄音|簡章/,
      use: {
        browserName: 'firefox',
        launchOptions: {
          firefoxUserPrefs: {
            'media.navigator.streams.fake': true,
            'media.navigator.permission.disabled': true,
          },
        },
      },
    },
  ],
  webServer: {
    command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --host 127.0.0.1 --port 4175 --strictPort`,
    url,
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      // Supabase CLI 的本機預設金鑰，每台電腦都一樣
      VITE_SUPABASE_PUBLISHABLE_KEY:
        'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
    },
  },
});
