import { useEffect, useRef } from 'preact/hooks';
import { TodoText, todoDisplay } from '../components/TodoCells';
import type { Profile } from '../state/profile';
import { abbrs, byId, data, statuses, today } from '../state/store';
import { PHASES, type Program } from '../types';
import { AbbrText, Bar } from './Gantt';
import { computeRange, monthTicks, PX_PER_DAY, xOf } from './scale';

/** 套用後的甘特圖，只能看不能改；有變動的列反白 */
export function PlanPreview({ profile, changed }: { profile: Profile; changed: Set<string> }) {
  const scroller = useRef<HTMLDivElement>(null);
  const px = PX_PER_DAY.month;
  const r = computeRange(data.value?.programs ?? [], today.value);
  const todayX = xOf(today.value, r, px);
  const st = statuses.value;
  const list = profile.settings.watchlist
    .map((id) => byId.value.get(id))
    .filter((p): p is Program => !!p)
    .sort((a, b) => st.get(a.id)!.key - st.get(b.id)!.key);
  const key = [...changed].join();

  const toChanged = () => {
    const el = scroller.current;
    const row = el?.querySelector<HTMLElement>('.g-row.changed');
    if (el && row) el.scrollTop = row.offsetTop;
  };
  // 對話框打開後才有寬度，等第一次量到再捲到今天
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      seen.disconnect();
      const info = el.querySelector<HTMLElement>('.g-head-info')!.offsetWidth;
      el.scrollLeft = Math.max(0, todayX - (el.clientWidth - info) * 0.4);
      toChanged();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [!list.length]);
  useEffect(toChanged, [key]);

  if (!list.length) return null;
  return (
    <div
      class="gantt compact with-todo extras-open plan-preview"
      ref={scroller}
      role="table"
      aria-label="套用後的甘特圖"
      tabIndex={0}
      style={{
        '--total-w': `${r.days * px}px`,
        '--px': `${px}px`,
        '--week-w': `${px * 7}px`,
        '--monday-x': `${((1 - ((r.start + 4) % 7) + 7) % 7) * px}px`,
        '--today-x': `${todayX + px / 2}px`,
      }}
    >
      <div class="g-head" role="row">
        <div class="g-head-info" role="columnheader" aria-label="系所與待辦" />
        <div class="g-head-time" role="columnheader" aria-label="時間軸">
          <div class="months">
            {monthTicks(r, px).map((m) => (
              <span key={m.x} class="month" style={{ left: `${m.x}px`, width: `${m.width}px` }}>
                <span class="month-label">{m.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div class="g-body" role="rowgroup">
        {list.map((p) => {
          const todo = todoDisplay(p, profile.settings.todo[p.id] ?? 0, today.value);
          return (
            <div key={p.id} class={`g-row${changed.has(p.id) ? ' changed' : ''}`} role="row">
              <div class="g-info" role="rowheader">
                <span class="abbr" title={`${p.school} ${p.deptDisplay}`}>
                  <AbbrText text={abbrs.value.get(p.id) ?? ''} />
                </span>
                <span class="c-todo">
                  <span class={todo.cls}>
                    <TodoText label={todo.label} short={todo.short} bars={todo.view.mode === 'result' ? null : todo.filled} />
                  </span>
                </span>
              </div>
              <div class="g-time" role="cell">
                {PHASES.map((k) => (
                  <Bar key={k} p={p} k={k} r={r} px={px} still />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
