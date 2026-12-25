/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 0：不顯示 GitHub 登入 */
  readonly VITE_GITHUB_LOGIN?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** demo：語音更新用假資料跑，正式建置不設定 */
}
