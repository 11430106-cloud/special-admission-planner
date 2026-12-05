import {perform} from '../state/store';
import { useComputed, useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { emptySelection, facetCounts, fuzzy, hasAnyFilter, normalizeQuery } from '../state/filter';
import { addToWatch, data, filtered, filters, query, removeFromWatch, showToast, sidebarOpen, watchSet } from '../state/store';
import type { Dimension } from '../types';
import { DIMENSION_LABEL } from '../types';
import { Icon } from './Icon';

const ORDER: Dimension[] = ['region', 'ownership', 'school', 'cluster', 'dept', 'plan'];
const SEARCHABLE: Dimension[] = ['school', 'dept'];
const SCROLL: Dimension[] = ['school', 'dept'];
/** 選項少、需要一眼看完的維度：筆數為 0 也照常列出（變淡） */
const SHOW_ALL: Dimension[] = ['region', 'ownership', 'cluster', 'plan'];

function setDim(d: Dimension, tokens: string[]) {
  filters.value = { ...filters.value, sel: { ...filters.value.sel, [d]: tokens } };
}
function toggle(d: Dimension, t: string) {
  const cur = filters.value.sel[d];
  setDim(d, cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]);
}

function Section({ d }: { d: Dimension }) {
  const q = useSignal('');
  const open = useSignal(d !== 'plan');
  const counts = useComputed(() => facetCounts(data.value!.programs, filters.value, d, query.value));
  const sel = filters.value.sel[d];
  const nq = normalizeQuery(q.value);
  // 已勾選的永遠列在最前面，不受搜尋與筆數影響，確保看得到也取消得了
  const all = data.value!.options[d];
  const picked = all.filter((o) => sel.includes(o.token));
  const rest = all.filter(
    (o) =>
      !sel.includes(o.token) &&
      (!nq || fuzzy(o.label, nq)) &&
      (SHOW_ALL.includes(d) || (counts.value.get(o.token) ?? 0) > 0),
  );
  const opts = SHOW_ALL.includes(d) ? all.filter((o) => sel.includes(o.token) || rest.includes(o)) : [...picked, ...rest];

  return (
    <section class="f-section">
      <button type="button" class="f-head" aria-expanded={open.value} onClick={() => (open.value = !open.value)}>
        <span>
          {DIMENSION_LABEL[d]}
          {sel.length > 0 && <span class="f-count">{sel.length}</span>}
        </span>
        <Icon name="chevron" size={16} />
      </button>
      {open.value && (
        <div class="f-body">
          {SEARCHABLE.includes(d) && (
            <input
              type="search"
              class="f-search"
              placeholder={`搜尋${DIMENSION_LABEL[d]}`}
              value={q.value}
              onInput={(e) => (q.value = (e.target as HTMLInputElement).value)}
            />
          )}
          <div class={`f-opts${d === 'region' || d === 'ownership' ? ' compact' : ''}${SCROLL.includes(d) ? ' scroll' : ''}`}>
            {opts.map((o) => (
              <label key={o.token} class={`f-opt${(counts.value.get(o.token) ?? 0) === 0 ? ' zero' : ''}`}>
                <input type="checkbox" checked={sel.includes(o.token)} onChange={() => toggle(d, o.token)} />
                <span>{o.label}</span>
                <span class="f-n">{counts.value.get(o.token) ?? 0}</span>
              </label>
            ))}
            {opts.length === 0 && <p class="f-note">沒有符合的選項</p>}
          </div>
          {sel.length > 0 && (
            <button type="button" class="link-like small" onClick={() => setDim(d, [])}>
              清除
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function FilterPanel({ onClose }: { onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (sidebarOpen.value && window.matchMedia('(max-width: 1023px)').matches) closeButton.current?.focus();
  }, [sidebarOpen.value]);
  if (!data.value) return null;
  const f = filters.value;
  const ws = watchSet.value;
  const newCount = filtered.value.filter((p) => !ws.has(p.id)).length;
  const inCount = filtered.value.length - newCount;
  return (
    <aside
      id="filter-panel"
      class={`filters${sidebarOpen.value ? ' open' : ''}`}
      aria-label="篩選"
      aria-hidden={!sidebarOpen.value}
      inert={!sidebarOpen.value}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div class="filters-head">
        <h2>篩選</h2>
        <button ref={closeButton} type="button" class="icon-btn" onClick={onClose} aria-label="收合側欄">
          <Icon name="close" />
        </button>
      </div>
      {ORDER.map((d) => (
        <Section key={d} d={d} />
      ))}
      <label class="f-opt f-toggle">
        <input
          type="checkbox"
          checked={f.showNotOffered}
          onChange={() => (filters.value = { ...f, showNotOffered: !f.showNotOffered })}
        />
        <span>包含本年度未招生</span>
      </label>
      <div class="filters-foot">
        <div class="foot-row">
          <span>
            <strong>{filtered.value.length}</strong> 筆
          </span>
          <button
            type="button"
            class="link-like small"
            disabled={!hasAnyFilter(f)}
            onClick={() => (filters.value = { sel: emptySelection(), showNotOffered: f.showNotOffered })}
          >
            清除條件
          </button>
        </div>
        <div class="foot-actions">
          <button
            type="button"
            class="btn primary"
            disabled={newCount === 0}
            onClick={async () => {
              const n = await perform(()=>addToWatch(filtered.value.map((p) => p.id)));
              if (n && n === newCount) showToast(`已加入 ${n} 個到觀察清單`, 'ok');
            }}
          >
            加入觀察清單（{newCount}）
          </button>
          <button
            type="button"
            class="btn"
            disabled={inCount === 0}
            onClick={async () => {
              const n = await perform(()=>removeFromWatch(filtered.value.map((p) => p.id)));
              if (n) showToast(`已從觀察清單移除 ${n} 個`, 'ok');
            }}
          >
            從觀察清單移除（{inCount}）
          </button>
        </div>
      </div>
    </aside>
  );
}
