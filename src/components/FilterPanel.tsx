import { useComputed, useSignal } from '@preact/signals';
import { applyFilters, emptySelection, facetCounts, fuzzy, hasAnyFilter, normalizeQuery } from '../state/filter';
import {
  addProgram,
  byId,
  data,
  excludes,
  filters,
  includes,
  inMyList,
  myList,
  setSidebar,
  sidebarOpen,
} from '../state/store';
import type { Dimension, Program } from '../types';
import { DIMENSION_LABEL } from '../types';
import { Icon } from './Icon';

const ORDER: Dimension[] = ['region', 'ownership', 'school', 'cluster', 'dept', 'plan'];
const SEARCHABLE: Dimension[] = ['school', 'dept'];
const SCROLL: Dimension[] = ['cluster', 'school', 'dept'];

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
  const counts = useComputed(() => facetCounts(data.value!.programs, filters.value, d));
  const sel = filters.value.sel[d];
  const nq = normalizeQuery(q.value);
  const opts = data.value!.options[d].filter(
    (o) => (!nq || fuzzy(o.label, nq)) && (sel.includes(o.token) || (counts.value.get(o.token) ?? 0) > 0),
  );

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

const label = (p: Program) => `${p.school} ${p.deptDisplay}`;

function Adjust() {
  const q = useSignal('');
  const nq = q.value.trim();
  const candidates = nq
    ? applyFilters(data.value!.programs, { sel: emptySelection(), showNotOffered: true }, nq)
        .filter((p) => !inMyList(p.id))
        .slice(0, 8)
    : [];
  const inc = includes.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p);
  const exc = excludes.value.map((id) => byId.value.get(id)).filter((p): p is Program => !!p);

  return (
    <section class="f-section">
      <h3 class="f-title">個別調整</h3>
      <input
        type="search"
        class="f-search"
        placeholder="加入其他系所"
        value={q.value}
        onInput={(e) => (q.value = (e.target as HTMLInputElement).value)}
      />
      {candidates.map((p) => (
        <button
          key={p.id}
          type="button"
          class="adj-row"
          onClick={() => {
            addProgram(p.id);
            q.value = '';
          }}
        >
          <Icon name="plus" size={16} />
          <span>{label(p)}</span>
        </button>
      ))}
      {nq && candidates.length === 0 && <p class="f-note">沒有可加入的系所</p>}

      {inc.length > 0 && (
        <>
          <p class="f-sub">已加入 {inc.length}</p>
          {inc.map((p) => (
            <div key={p.id} class="adj-row static">
              <span>{label(p)}</span>
              <button
                type="button"
                class="icon-btn sm"
                aria-label={`移除 ${label(p)}`}
                onClick={() => (includes.value = includes.value.filter((x) => x !== p.id))}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
        </>
      )}
      {exc.length > 0 && (
        <>
          <p class="f-sub">已隱藏 {exc.length}</p>
          {exc.map((p) => (
            <div key={p.id} class="adj-row static muted">
              <span>{label(p)}</span>
              <button type="button" class="link-like small" onClick={() => addProgram(p.id)}>
                恢復
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

export function FilterPanel() {
  if (!data.value) return null;
  const f = filters.value;
  return (
    <aside class={`filters${sidebarOpen.value ? ' open' : ''}`} aria-label="篩選與我的清單" aria-hidden={!sidebarOpen.value}>
      <div class="filters-head">
        <h2>我的清單</h2>
        <button type="button" class="icon-btn" onClick={() => setSidebar(false)} aria-label="收合側欄">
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
      <Adjust />
      <div class="filters-foot">
        <span>
          共 <strong>{myList.value.length}</strong> 個系所
        </span>
        <button
          type="button"
          class="btn"
          disabled={!hasAnyFilter(f)}
          onClick={() => (filters.value = { sel: emptySelection(), showNotOffered: f.showNotOffered })}
        >
          清除條件
        </button>
      </div>
    </aside>
  );
}
