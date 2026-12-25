import { useSignal } from '@preact/signals';
import { useRef } from 'preact/hooks';
import { reading, uploadBrochure } from '../preparation/upload';
import { showToast } from '../state/store';
import { account, syncEnabled } from '../state/sync';
import { Modal } from './Modal';
import { SignInButton } from './SignInButton';

/** 要驗證碼的簡章網站抓不到，由使用者下載後上傳 */
export function BrochureUpload({ school, again }: { school: string; again: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const signingIn = useSignal(false);
  if (!syncEnabled) return null;
  const fail = (e: unknown) => showToast((e as Error).message, 'error');
  if (!account.value)
    return (
      <>
        <button type="button" class="btn" onClick={() => (signingIn.value = true)}>
          登入後上傳簡章
        </button>
        {signingIn.value && (
          <Modal title="登入" onClose={() => (signingIn.value = false)}>
            <SignInButton />
          </Modal>
        )}
      </>
    );
  const upload = async (file: File) => {
    try {
      const missing = await uploadBrochure(file, school);
      if (missing.length) showToast(`簡章裡找不到${missing.join('、')}`, 'error');
      else showToast('已整理好', 'ok');
    } catch (e) {
      fail(e);
    }
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void upload(file);
        }}
      />
      <button
        type="button"
        class={again ? 'btn' : 'btn primary'}
        disabled={!!reading.value}
        onClick={() => input.current?.click()}
      >
        {reading.value === school ? '整理中' : again ? '重新上傳簡章' : '上傳簡章'}
      </button>
    </>
  );
}
