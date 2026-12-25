import {perform} from '../state/store';
import { useComputed, useSignal } from '@preact/signals';
import { memo } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { dayNum, shortDate } from '../lib/dates';
import { formatDateValue } from '../lib/parse';
import {
  abbrs,
  sidebarOpen,
  todoOn,
  clashes,
  compact,
  data,
  detailId,
  toggleWatch,
  linksId,
  scale,
  statuses,
  rows,
  today,
} from '../state/store';
import type { PhaseKey, Program } from '../types';
import { PHASE_LABEL, PHASES } from '../types';
import { Icon } from '../components/Icon';
import { PortfolioCell, TodoCell } from '../components/TodoCells';
import { computeRange, dayTicks, monthTicks, PX_PER_DAY, xOf, type Range } from './scale';
import type { Status } from './status';

export const shortSchool = (s: string) => s.replace(/^國立/, '').replace(/\(.*?\)|（.*?）/g, '');

interface Tip {
  x: number;
  y: number;
  text: string;
}
const tip = { set: (_t: Tip | null) => {} };

export function Bar({ p, k, r, px, clash, still }: { p: Program; k: PhaseKey; r: Range; px: number; clash?: string; still?: boolean }) {
  const v = p.phases[k];
  if (v.kind !== 'date') return null;
  const x = xOf(v.start, r, px);
  const days = dayNum(v.end) - dayNum(v.start) + 1;
  const label = `${PHASE_LABEL[k]} ${formatDateValue(v)}${clash ? `，${clash}` : ''}`;
  const single = days === 1;
  const w = days * px;
  const show = (e: PointerEvent | FocusEvent) => {
    const el = e.currentTarget as HTMLElement;
    const b = el.getBoundingClientRect();
    tip.set({ x: b.left + b.width / 2, y: b.bottom + 6, text: label });
  };
  const cls = `bar bar-${k}${single ? ' bar-single' : ''}${v.tentative ? ' tentative' : ''}${clash ? ' clash' : ''}`;
  const style = single ? { left: `${x + px / 2}px` } : { left: `${x}px`, width: `${w}px` };
  if (still) return <span class={cls} style={style} role="img" aria-label={label} title={label} />;
  return (
    <button
      type="button"
      class={cls}
      style={style}
      aria-label={label}
      onPointerEnter={show}
      onPointerLeave={() => tip.set(null)}
      onFocus={show}
      onBlur={() => tip.set(null)}
      onClick={() => (detailId.value = p.id)}
    >
      {!single && w >= 56 && (k === 'register' || k === 'exam') && <span class="bar-text">{PHASE_LABEL[k]}</span>}
    </button>
  );
}

/** 「輔大資安（AI 學程）」：括號整段不拆行 */
export function AbbrText({ text }: { text: string }) {
  const i = text.indexOf('（');
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span class="abbr-tag">{text.slice(i)}</span>
    </>
  );
}

const Row = memo(function Row({
  p,
  status,
  r,
  px,
  todayX,
  compactMode,
  watched,
  preview,
  clash,
  showTodo,
}: {
  p: Program;
  status: Status;
  r: Range;
  px: number;
  todayX: number;
  compactMode: boolean;
  watched: boolean;
  preview: boolean;
  /** 考試日期重疊提示 */
  clash?: { text: string; sure: boolean };
  showTodo: boolean;
}) {
  const hasDates = PHASES.some((k) => p.phases[k].kind === 'date');
  const full = `${p.school} ${p.deptDisplay}`;
  const extra = (
    <>
      {showTodo && (watched ? <TodoCell id={p.id} name={full} /> : <span class="c-todo" />)}
      {watched ? <PortfolioCell id={p.id} name={full} /> : <span class="c-port" />}
    </>
  );
  const notOffered = status.tone === 'none' && status.label === '本年度未招生';
  const badge = (
    <span class={`badge tone-${status.tone}`}>
      {status.label}
      {clash && <span class={`clash-tag${clash.sure ? ' sure' : ''}`}>{clash.sure ? '同日考試' : '日期可能重疊'}</span>}
    </span>
  );
  const watchBtn = (
    <button
      type="button"
      class={`watch-btn${watched ? ' on' : ''}`}
      aria-pressed={watched}
      aria-label={watched ? `從觀察清單移除 ${full}` : `加入觀察清單 ${full}`}
      title={watched ? '移出觀察清單' : '加入觀察清單'}
      onClick={() => {void perform(()=>toggleWatch(p.id));}}
    >
      <Icon name={watched ? 'bookmark-fill' : 'bookmark'} size={16} />
    </button>
  );
  const link =
    p.links.length > 0 ? (
      <button type="button" class="link-btn" onClick={() => (linksId.value = p.id)} aria-label={`${full} 連結`} title="連結">
        <Icon name="link" size={16} />
      </button>
    ) : (
      <span class="muted">—</span>
    );
  return (
    <div class={`g-row${notOffered ? ' not-offered' : ''}${preview ? ' preview' : ''}`} role="row">
      {compactMode ? (
        <div class="g-info" role="rowheader">
          <div class="c-name">
            <div class="name-text">
              <button type="button" class="abbr" onClick={() => (detailId.value = p.id)} title={full}>
                <AbbrText text={abbrs.value.get(p.id) ?? ''} />
              </button>
              {badge}
            </div>
            {/* 圖示直排在右側，名稱才能用滿寬度 */}
            <div class="name-icons">
              {watchBtn}
              {p.links.length > 0 && (
                <button type="button" class="link-icon" onClick={() => (linksId.value = p.id)} aria-label={`${full} 連結`}>
                  <Icon name="link" size={15} />
                </button>
              )}
            </div>
          </div>
          {extra}
        </div>
      ) : (
        <div class="g-info" role="rowheader">
          {watchBtn}
          <span class="c-school" title={p.school}>
            <span class="school-name">{p.school}</span>
            {badge}
          </span>
          <span class="c-cluster" title={p.clusters.join('、')}>
            {p.clusters.join('、')}
          </span>
          <button type="button" class="c-dept" onClick={() => (detailId.value = p.id)} title={full}>
            <span class="dept-name">
              {p.deptDisplay}
              {p.plan === '願景計畫' && <span class="plan-tag">願景</span>}
            </span>
            <span class="dept-sub">
              <span class="school-short">{shortSchool(p.school)}</span>
              {badge}
            </span>
          </button>
          <span class="c-quota" title={`招生名額 ${p.quotaText}`}>
            {p.quota ?? <span class="muted">{p.quotaText}</span>}
          </span>
          <span class="c-link">{link}</span>
          {extra}
        </div>
      )}
      <div class="g-time">
        {hasDates ? (
          PHASES.map((k) => <Bar key={k} p={p} k={k} r={r} px={px} clash={k === 'exam' ? clash?.text : undefined} />)
        ) : (
          <span class="g-empty" style={{ left: `${Math.max(todayX + 8, 8)}px` }}>
            {notOffered ? '本年度未招生' : '尚未公告'}
          </span>
        )}
      </div>
    </div>
  );
});

export function Gantt({ extrasOpen = false }: { extrasOpen?: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const tipState = useSignal<Tip | null>(null);
  tip.set = (t) => (tipState.value = t);

  const range = useComputed(() => computeRange(data.value?.programs ?? [], today.value));
  const px = PX_PER_DAY[scale.value];
  const r = range.value;
  const totalW = r.days * px;
  const todayX = xOf(today.value, r, px);
  const months = monthTicks(r, px);
  const days = scale.value === 'week' ? dayTicks(r, px) : dayTicks(r, px).filter((d) => d.monday);
  const wd0 = (r.start + 4) % 7;
  const mondayOffset = ((1 - wd0 + 7) % 7) * px;

  const scrollToToday = (smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    const info = el.querySelector<HTMLElement>('.g-head-info')?.offsetWidth ?? 0;
    const left = todayX - (el.clientWidth - info) * 0.25;
    el.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
  };

  useLayoutEffect(() => scrollToToday(false), [px, r.start, compact.value, extrasOpen, sidebarOpen.value]);
  useEffect(() => {
    const h = () => scrollToToday(true);
    window.addEventListener('sag:today', h);
    return () => window.removeEventListener('sag:today', h);
  });
  useEffect(() => {
    const el = scroller.current;
    const hide = () => (tipState.value = null);
    el?.addEventListener('scroll', hide, { passive: true });
    return () => el?.removeEventListener('scroll', hide);
  }, []);

  const groups = rows.value;
  const st = statuses.value;
  const isCompact = compact.value;
  const showTodo = todoOn.value && !sidebarOpen.value;
  const clashBy = clashes.value.byId;
  const ab = abbrs.value;
  const clashText = (id: string) => {
    const m = clashBy.get(id);
    if (!m) return undefined;
    const sure = [...m].filter(([, v]) => v).map(([o]) => ab.get(o));
    const maybe = [...m].filter(([, v]) => !v).map(([o]) => ab.get(o));
    const text = [sure.length && `與${sure.join('、')}同日考試`, maybe.length && `與${maybe.join('、')}考試日期可能重疊`].filter(Boolean).join('；');
    return { text, sure: sure.length > 0 };
  };

  return (
    <div
      class={`gantt${isCompact ? ' compact' : ''}${showTodo ? ' with-todo' : ''}${extrasOpen ? ' extras-open' : ''}`}
      ref={scroller}
      role="table"
      aria-label="招生時程甘特圖"
      style={{
        '--total-w': `${totalW}px`,
        '--px': `${px}px`,
        '--week-w': `${px * 7}px`,
        '--monday-x': `${mondayOffset}px`,
        '--today-x': `${todayX + px / 2}px`,
      }}
    >
      <div class="g-head" role="row">
        <div class="g-head-info" role="columnheader">
          {isCompact ? (
            <>
              <span class="c-name">系所</span>
              {showTodo && <span class="c-todo">待辦</span>}
              <span class="c-port">備審</span>
            </>
          ) : (
            <>
              <span aria-hidden="true" />
              <span class="c-school">學校</span>
              <span class="c-cluster">學群</span>
              <span class="c-dept">系所</span>
              <span class="c-quota">名額</span>
              <span class="c-link">連結</span>
              {showTodo && <span class="c-todo">待辦</span>}
              <span class="c-port">備審</span>
            </>
          )}
        </div>
        <div class="g-head-time" role="columnheader" aria-label="時間軸">
          <div class="months">
            {months.map((m) => (
              <span key={m.x} class="month" style={{ left: `${m.x}px`, width: `${m.width}px` }}>
                <span class="month-label">{m.label}</span>
              </span>
            ))}
          </div>
          <div class="days">
            {days.map((d) => (
              <span
                key={d.x}
                class={`day${d.weekend ? ' weekend' : ''}${d.monday ? ' monday' : ''}`}
                style={{ left: `${d.x}px`, width: scale.value === 'week' ? `${px}px` : undefined }}
              >
                {d.label}
              </span>
            ))}
          </div>
          <span class="today-flag" style={{ left: `${todayX + px / 2}px` }}>
            今天 {shortDate(today.value)}
          </span>
        </div>
      </div>
      <div class="g-body" role="rowgroup">
        {groups.watched.map((p) => (
          <Row key={p.id} p={p} status={st.get(p.id)!} r={r} px={px} todayX={todayX} compactMode={isCompact} watched preview={false} clash={clashText(p.id)} showTodo={showTodo} />
        ))}
        {groups.preview.length > 0 && (
          <div class="g-sep" role="row">
            <span>未加入（{groups.preview.length}）</span>
          </div>
        )}
        {groups.preview.map((p) => (
          <Row key={p.id} p={p} status={st.get(p.id)!} r={r} px={px} todayX={todayX} compactMode={isCompact} watched={false} preview showTodo={showTodo} />
        ))}
      </div>
      {tipState.value && (
        <div class="tooltip" role="tooltip" style={{ left: `${tipState.value.x}px`, top: `${tipState.value.y}px` }}>
          {tipState.value.text}
        </div>
      )}
    </div>
  );
}
