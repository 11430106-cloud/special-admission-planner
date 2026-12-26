import { googleClientId } from '../calendar/link';
import { showToast } from '../state/store';
import { signInGithub, signInGoogle } from '../state/sync';

export function SignInButton() {
  const button = (name: string, signIn: () => Promise<void>, primary: boolean) => (
    <button
      type="button"
      class={`btn${primary ? ' primary' : ''}`}
      onClick={() => void signIn().catch((e) => showToast((e as Error).message, 'error'))}
    >
      使用 {name} 登入
    </button>
  );
  return (
    <div class="sign-in">
      {googleClientId && button('Google', () => signInGoogle(googleClientId!), true)}
      {import.meta.env.VITE_GITHUB_LOGIN !== '0' && button('GitHub', signInGithub, !googleClientId)}
    </div>
  );
}
