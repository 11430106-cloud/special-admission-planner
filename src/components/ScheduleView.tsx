import {preparation,commitPreparation,watched} from '../state/store';
import {plannerFocus,plannerProgram,plannerView} from '../preparation/route';
import {perform} from '../state/store';
import { useSignal } from '@preact/signals';
import { Gantt } from '../gantt/Gantt';
import { emptySelection, hasAnyFilter } from '../state/filter';
import { formatDateValue } from '../lib/parse';
import {
  detailId,
  filters,
  query,
  rows,
  openFilters,
  openPage,
  scheduleView,
  statuses,
  todoOn,
  toggleWatch,
  visible,
  watchlist,
} from '../state/store';
import { PHASE_LABEL, PHASES, type Program } from '../types';
import { Icon } from './Icon';
import { PhaseLegend } from './PhaseLegend';
import { PortfolioCell, TodoCell } from './TodoCells';

function ProgramDates({ program: p, watched }: { program: Program; watched: boolean }) {
  const status = statuses.value.get(p.id);
  const fullName = `${p.school} ${p.deptDisplay}`;
  return (
    <article class="schedule-item">
      <div class="schedule-item-head">
        <div class="schedule-item-name">
          <span class="schedule-school">{p.school}</span>
          <h3>
            <button type="button" class="schedule-name" onClick={() => (detailId.value = p.id)} title="查看系所詳情">
              {p.deptDisplay}
            </button>
          </h3>
          {status && <span class={`badge tone-${status.tone}`}>{status.label}</span>}
        </div>
        <button
          type="button"
          class={`watch-btn${watched ? ' on' : ''}`}
          aria-pressed={watched}
          aria-label={`${watched ? '從觀察清單移除' : '加入觀察清單'} ${fullName}`}
          onClick={() => {void perform(()=>toggleWatch(p.id));}}
        >
          <Icon name={watched ? 'bookmark-fill' : 'bookmark'} />
        </button>
      </div>
      <dl class="schedule-dates">
        {PHASES.flatMap((phase) => [
          ...(phase === 'exam' && p.stage1 && p.stage1 !== 'none'
            ? [
                <div key="stage1">
                  <dt>複試名單</dt>
                  <dd>{p.stage1.replace(/-/g, '/')}</dd>
                </div>,
              ]
            : []),
          <div key={phase}>
            <dt>{PHASE_LABEL[phase]}</dt>
            <dd>{formatDateValue(p.phases[phase])}</dd>
          </div>,
        ])}
      </dl>
      {watched && (
        <div class="schedule-item-extras" aria-label={`${fullName} 待辦與備審`}>
          {todoOn.value && <TodoCell id={p.id} name={fullName} />}
          <span class="small muted">備審</span>
          <PortfolioCell id={p.id} name={fullName} />
        </div>
      )}
    </article>
  );
}

export function ScheduleView() {
  const view = scheduleView;
  const extrasOpen = useSignal(false);
  const groups = rows.value;
  const empty = visible.value.length === 0;
  const firstUse = !watchlist.value.length && !hasAnyFilter(filters.value) && !query.value.trim();
  const clearSearch = () => {
    query.value = '';
    filters.value = { sel: emptySelection(), showNotOffered: false };
    document.getElementById('program-search')?.focus();
  };

  return (
    <>
      <div class="chart-tools"><button class="btn" id="planner-open" onClick={()=>{plannerProgram.value="";plannerFocus.value="planner-open";plannerView.value="applications";}}>我的申請</button><button class="btn" id="compare-open" onClick={async()=>{if(!preparation.peek().compareInitialized){const ok=await perform(()=>{const p=structuredClone(preparation.peek());p.compareSelection=watched.peek().slice(0,2).map(p=>p.id);p.compareInitialized=true;commitPreparation(p);return true;});if(!ok)return;}plannerProgram.value="";plannerFocus.value="compare-open";plannerView.value="compare";}}>比較</button>
        <div class="chart-view-controls">
          <div class="seg" role="group" aria-label="時程顯示方式">
            <button type="button" aria-pressed={view.value === 'timeline'} onClick={() => (view.value = 'timeline')}>
              甘特圖
            </button>
            <button type="button" aria-pressed={view.value === 'list'} onClick={() => (view.value = 'list')}>
              日期清單
            </button>
          </div>
          {watchlist.value.length > 0 && (
            <button
              type="button"
              class={`btn chart-columns-toggle${extrasOpen.value ? ' active' : ''}`}
              aria-pressed={extrasOpen.value}
              aria-label={extrasOpen.value ? '收起待辦與備審' : '顯示待辦與備審'}
              onClick={() => (extrasOpen.value = !extrasOpen.value)}
            >
              待辦與備審
            </button>
          )}
        </div>
        {view.value === 'timeline' && <PhaseLegend />}
      </div>
      <div class={`schedule-content${view.value === 'list' ? ' list-view' : ''}`}>
        {view.value === 'timeline' ? (
          <Gantt extrasOpen={extrasOpen.value} />
        ) : (
          <div class={`schedule-list${extrasOpen.value ? ' extras-open' : ''}`} aria-label="校系日期清單">
            {groups.watched.length > 0 && (
              <section aria-label="觀察清單">
                <h2 class="schedule-group-title">觀察清單（{groups.watched.length}）</h2>
                {groups.watched.map((p) => <ProgramDates key={p.id} program={p} watched />)}
              </section>
            )}
            {groups.preview.length > 0 && (
              <section aria-label="尚未加入觀察清單的校系">
                <h2 class="schedule-group-title">未加入（{groups.preview.length}）</h2>
                {groups.preview.map((p) => <ProgramDates key={p.id} program={p} watched={false} />)}
              </section>
            )}
          </div>
        )}
        {empty && (
          <section class="schedule-empty" role="status">
            <h2>{firstUse ? '尚未加入校系' : '沒有符合的校系'}</h2>
            <div class="empty-actions">
              {firstUse ? (
                <button type="button" class="btn primary" onClick={() => document.getElementById('program-search')?.focus()}>
                  搜尋校系
                </button>
              ) : (
                <button type="button" class="btn primary" onClick={clearSearch}>清除搜尋與篩選</button>
              )}
              <button type="button" class="btn" onClick={openFilters}>篩選學校</button>
              {firstUse && <button type="button" class="btn" onClick={() => openPage('help')}>使用說明</button>}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
