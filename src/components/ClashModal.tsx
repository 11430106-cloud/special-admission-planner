import {markClashSeen} from '../state/store';
import {perform,setClashDaily} from '../state/store';
import { shortDate } from '../lib/dates';
import { formatDateValue } from '../lib/parse';
import { abbrs, byId, clashDaily, clashes, clashView, detailId, modal, openClash } from '../state/store';
import { Modal } from './Modal';

const WEEK = '日一二三四五六';
const md = (iso: string) => `${shortDate(iso)}（${WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()]}）`;

export function ClashModal() {
  const all = clashes.value.list;
  const { focus, daily } = clashView.value;
  const hit = focus ? new Set(focus) : null;
  const list = hit ? all.filter((c) => c.ids.some((id) => hit.has(id))) : all;
  return (
    <Modal onShown={markClashSeen} title="考試撞期" onClose={() => (modal.value = null)}>
      {list.length === 0 ? (
        <p class="muted">沒有撞期</p>
      ) : (
        <>
          <p class="muted small">請確認各校的報到及面試時間。</p>
          <ol class="clash-list">
            {list.map((c) => (
              <li key={`${c.start}|${c.ids.join()}`} class={c.sure ? 'sure' : ''}>
                <div class="clash-day">
                  <span class="phase-date">{c.start === c.end ? md(c.start) : `${md(c.start)}～${md(c.end)}`}</span>
                  <span class="clash-kind">{c.sure ? '含同日考試' : '日期可能重疊'}</span>
                </div>
                <ul>
                  {c.ids.map((id) => {
                    const p = byId.value.get(id)!;
                    return (
                      <li key={id}>
                        <button type="button" class={`clash-item${hit?.has(id) ? ' new' : ''}`} onClick={()=>{modal.value=null;detailId.value=id;}}>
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
        </>
      )}
      {(daily || (hit && all.length > list.length)) && (
        <div class="clash-foot">
          {daily && (
            <label class="f-opt f-toggle">
              <input type="checkbox" checked={!clashDaily.value} onChange={()=>{void perform(()=>setClashDaily(!clashDaily.peek()));}} />
              <span>不再每日通知</span>
            </label>
          )}
          {hit && all.length > list.length && (
            <button type="button" class="link-like" onClick={() => openClash()}>
              全部撞期 {all.length} 組
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
