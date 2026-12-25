import { useSignal } from '@preact/signals';
import { PlanPreview } from '../gantt/PlanPreview';
import { abbrs, byId } from '../state/store';
import type { Row } from '../voice/changes';
import { place } from '../voice/plan';
import {
  chooseProgram,
  closeReview,
  draft,
  confirmReview,
  phase,
  review,
  toggleEntry,
} from '../voice/flow';
import { Modal } from './Modal';
import { VoiceInput } from './VoiceInput';

const name = (id: string) => abbrs.value.get(id) ?? '';

function ReviewGroup({ rows }: { rows: Row[] }) {
  const [{ entry: first, text }] = rows;
  const p = first.programId ? byId.value.get(first.programId) : null;
  return (
    <li>
      {p && !first.chosen ? (
        <strong title={`${p.school} ${p.deptDisplay}`}>{name(p.id)}</strong>
      ) : first.candidates.length ? (
        <select
          class="select"
          aria-label={`${first.heard || text} 是哪個校系`}
          value={first.programId ?? ''}
          onChange={(e) => chooseProgram(first, e.currentTarget.value)}
        >
          <option value="" disabled>
            {first.heard ? `${first.heard}？` : '哪個校系？'}
          </option>
          {first.candidates.map((id) => (
            <option key={id} value={id}>
              {name(id)}
            </option>
          ))}
        </select>
      ) : (
        <strong>{first.heard || '哪個校系？'}</strong>
      )}
      <ul>
        {rows.map(({ entry, text, blocked }) => (
          <li key={entry.id} class={blocked ? 'blocked' : undefined}>
            <label>
              <input
                type="checkbox"
                checked={entry.on && !blocked}
                disabled={!!blocked}
                onChange={(e) => toggleEntry(entry.id, e.currentTarget.checked)}
              />
              <span class="review-text">
                <span>{text}</span>
                {blocked && <span>{blocked}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** 套用前的核對：上面是改完的樣子，下面一項一項勾 */
export function ReviewSheet() {
  const saving = useSignal(false);
  const r = review.value;
  if (!r) return null;
  const groups = new Map<string, Row[]>();
  for (const row of r.rows) {
    // 選完校系還在原位，鍵盤才能接著操作
    const key = row.entry.chosen ? `?${row.entry.heard}` : place(row.entry);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const on = r.rows.filter((x) => x.entry.on && !x.blocked);
  const ready =
    on.length > 0 &&
    on.every((x) => x.entry.programId) &&
    phase.value === 'idle' &&
    // 講了修正還沒送出
    !draft.value.trim() &&
    !saving.value;
  return (
    <Modal
      title="確認修改"
      wide
      backdropClose={false}
      onClose={closeReview}
      footer={
        <>
          <VoiceInput hint="哪裡不對，直接說" />
          <button
            type="button"
            class="btn primary review-confirm"
            disabled={!ready}
            onClick={async () => {
              saving.value = true;
              await confirmReview();
              saving.value = false;
            }}
          >
            確認
          </button>
        </>
      }
    >
      <PlanPreview profile={r.profile} changed={r.changed} />
      <ul class="review-list" aria-live="polite">
        {[...groups].map(([key, rows]) => (
          <ReviewGroup key={key} rows={rows} />
        ))}
      </ul>
    </Modal>
  );
}
