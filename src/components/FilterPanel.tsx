import { useComputed, useSignal } from '@preact/signals';
import { emptySelection, facetCounts, fuzzy, hasAnyFilter, normalizeQuery } from '../state/filter';
import { data, filterOpen, filtered, filters } from '../state/store';
import type { Dimension } from '../types';
import { DIMENSION_LABEL } from '../types';
import { Icon } from './Icon';

const SEARCHABLE: Dimension[] = ['school', 'dept'];
const ORDER: Dimension[] = ['region', 'ownership', 'school', 'dept', 'cluster', 'plan'];

function toggle(d: Dimension, t: string) {
  const cur = filters.value.sel[d];
  const next = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t];
  filters.value = { ...filters.value, sel: { ...filters.value.sel, [d]: next } };
}

function setDim(d: Dimension, tokens: string[]) {
  filters.value = { ...filters.value, sel: { ...filters.value.sel, [d]: tokens } };
}

function Section({ d }: { d: Dimension }) {
  const q = useSignal('');
  const open = useSignal(d !== 'plan');
  const counts = useComputed(() => facetCounts(data.value!.programs, filters.value, d));
  const sel = filters.value.sel[d];
  const nq = normalizeQuery(q.value);
  const opts = data.value!.options[d].filter((o) => {
    if (nq && !fuzzy(o.label, nq)) return false;
    return sel.includes(o.token) || (counts.value.get(o.token) ?? 0) > 0;
  });
  const securityTokens =
    d === 'dept'
      ? data.value!.options.dept.filter((o) => /資安|資訊安全|網路安全/.test(o.label)).map((o) => o.token)
      : [];
  const allSecurity = securityTokens.length > 0 && securityTokens.every((t) => sel.includes(t));
  const compact = d === 'region' || d === 'ownership';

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
          {d === 'dept' && securityTokens.length > 0 && (
            <label class="f-opt f-quick">
              <input
                type="checkbox"
                checked={allSecurity}
                onChange={() =>
                  setDim(
                    'dept',
                    allSecurity
                      ? sel.filter((t) => !securityTokens.includes(t))
                      : [...new Set([...sel, ...securityTokens])],
                  )
                }
              />
              <span>資安相關（全選）</span>
              <span class="f-n">{securityTokens.length}</span>
            </label>
          )}
          <div class={`f-opts${compact ? ' compact' : ''}${SEARCHABLE.includes(d) || d === 'cluster' ? ' scroll' : ''}`}>
            {opts.map((o) => {
              const n = counts.value.get(o.token) ?? 0;
              return (
                <label key={o.token} class={`f-opt${n === 0 ? ' zero' : ''}`}>
                  <input type="checkbox" checked={sel.includes(o.token)} onChange={() => toggle(d, o.token)} />
                  <span>{o.label}</span>
                  <span class="f-n">{n}</span>
                </label>
              );
            })}
            {opts.length === 0 && <p class="muted small">沒有符合的選項</p>}
          </div>
          {sel.length > 0 && (
            <button type="button" class="link-like" onClick={() => setDim(d, [])}>
              清除{DIMENSION_LABEL[d]}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function FilterPanel() {
  if (!data.value) return null;
  const f = filters.value;
  return (
    <aside class={`filters${filterOpen.value ? ' open' : ''}`} aria-label="篩選設定">
      <div class="filters-head">
        <h2>篩選設定</h2>
        <button type="button" class="icon-btn only-narrow" onClick={() => (filterOpen.value = false)} aria-label="關閉篩選">
          <Icon name="close" />
        </button>
      </div>
      <p class="f-hint">同一類勾選多個為「或」，不同類之間為「且」。</p>
      {ORDER.map((d) => (
        <Section key={d} d={d} />
      ))}
      <label class="f-opt f-toggle">
        <input
          type="checkbox"
          checked={f.showNotOffered}
          onChange={() => (filters.value = { ...f, showNotOffered: !f.showNotOffered })}
        />
        <span>顯示本年度未招生</span>
      </label>
      <div class="filters-foot">
        <span>
          符合 <strong>{filtered.value.length}</strong> 筆
        </span>
        <button
          type="button"
          class="btn"
          disabled={!hasAnyFilter(f)}
          onClick={() => (filters.value = { sel: emptySelection(), showNotOffered: f.showNotOffered })}
        >
          全部清除
        </button>
        <button type="button" class="btn primary only-narrow" onClick={() => (filterOpen.value = false)}>
          看結果
        </button>
      </div>
    </aside>
  );
}

