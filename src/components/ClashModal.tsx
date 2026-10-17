import { shortDate } from '../lib/dates';
import { formatDateValue } from '../lib/parse';
import { abbrs, byId, clashes, detailId, modal } from '../state/store';
import { Modal } from './Modal';

const WEEK = '日一二三四五六';
const md = (iso: string) => `${shortDate(iso)}（${WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()]}）`;

export function ClashModal() {
  const list = clashes.value.list;
  return (
    <Modal title="考試撞期" onClose={() => (modal.value = null)}>
      {list.length === 0 ? (
        <p class="muted">沒有撞期</p>
      ) : (
        <ol class="clash-list">
          {list.map((c) => (
            <li key={`${c.start}|${c.ids.join()}`} class={c.sure ? 'sure' : ''}>
              <div class="clash-day">
                <span class="phase-date">{c.start === c.end ? md(c.start) : `${md(c.start)}～${md(c.end)}`}</span>
                <span class="clash-kind">{c.sure ? '撞期' : '可能撞期'}</span>
              </div>
              <ul>
                {c.ids.map((id) => {
                  const p = byId.value.get(id)!;
                  return (
                    <li key={id}>
                      <button type="button" class="clash-item" onClick={() => (detailId.value = id)}>
                        <span class="clash-name" title={`${p.school} ${p.deptDisplay}`}>
                          {abbrs.value.get(id)}
                        </span>
                        <span class="phase-date muted">{formatDateValue(p.phases.exam)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
