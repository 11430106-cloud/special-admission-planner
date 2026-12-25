import { useSignal } from '@preact/signals';
import { formatUtc8 } from '../lib/dates';
import { emptyProfile, type Profile } from '../state/profile';
import { conflict, resolveConflict, syncError } from '../state/sync';
import { Modal } from './Modal';

const count = (p: Profile) =>
  `${p.settings.watchlist.length} 個校系、${Object.keys(p.preparation.materials).length} 份資料`;

export function ConflictModal() {
  const pending = useSignal(false);
  const c = conflict.value;
  if (!c) return null;
  const choose = async (keep: 'cloud' | 'device') => {
    pending.value = true;
    await resolveConflict(keep);
    pending.value = false;
  };
  const option = (keep: 'cloud' | 'device', label: string, p: Profile | null) => (
    <button
      type="button"
      class="btn conflict-option"
      disabled={pending.value}
      onClick={() => void choose(keep)}
    >
      <strong>{label}</strong>
      <span>{count(p ?? emptyProfile())}</span>
      {p && <span>{formatUtc8(p.updatedAt)}</span>}
    </button>
  );
  return (
    <Modal title="要留哪一份？" onClose={() => (conflict.value = null)}>
      {syncError.value && <p role="alert">{syncError.value}</p>}
      <div class="conflict">
        {option('cloud', '用雲端', c.remote?.profile ?? null)}
        {option('device', '用這台', c.local)}
      </div>
      <p class="small muted">沒選的那份會下載成備份</p>
    </Modal>
  );
}
