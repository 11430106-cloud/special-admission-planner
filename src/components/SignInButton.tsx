import { googleClientId } from '../calendar/link';
import { showToast } from '../state/store';
import { signIn } from '../state/sync';

export function SignInButton() {
  const button = (provider: 'google' | 'github', name: string, primary: boolean) => (
    <button
      type="button"
      class={`btn${primary ? ' primary' : ''}`}
      onClick={() =>
        void signIn(provider).catch((e) => showToast((e as Error).message, 'error'))
      }
    >
      使用 {name} 登入
    </button>
  );
  return (
    <div class="sign-in">
      {googleClientId && button('google', 'Google', true)}
      {import.meta.env.VITE_GITHUB_LOGIN !== '0' && button('github', 'GitHub', !googleClientId)}
    </div>
  );
}
