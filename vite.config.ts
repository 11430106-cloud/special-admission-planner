import preact from '@preact/preset-vite';
import { defineConfig, loadEnv } from 'vite';

/** 有設定 Supabase、Google 日曆時，把網址加進 CSP */
const supabaseCsp = (url: string | undefined, google: string | undefined) => ({
  name: 'supabase-csp',
  transformIndexHtml: (html: string) => {
    if (!url) return html;
    const { origin } = new URL(url);
    const out = html.replace(
      "connect-src 'self'",
      `connect-src 'self' ${origin} ${origin.replace(/^http/, 'ws')}${google ? ' https://www.googleapis.com' : ''}`,
    );
    if (out === html) throw Error('index.html 找不到 connect-src');
    return out;
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
  base: process.env.BASE_PATH ?? '/special-admission-planner/',
  plugins: [
    preact(),
    supabaseCsp(env.VITE_SUPABASE_URL, env.VITE_GOOGLE_CLIENT_ID),
  ],
  build: { target: 'es2020' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  } as any;
});
