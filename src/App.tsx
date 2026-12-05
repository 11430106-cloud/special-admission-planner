import {plannerView} from './preparation/route';
import { Planner } from './components/Planner';
import { useEffect } from 'preact/hooks';
import { CalendarModal } from './components/CalendarModal';
import { ClashModal } from './components/ClashModal';
import { FeeCalculator } from './components/FeeCalculator';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterPanel } from './components/FilterPanel';
import { Icon } from './components/Icon';
import { LinksModal } from './components/LinksModal';
import { SettingsModal } from './components/OtherModals';
import { MoreMenu } from './components/MoreMenu';
import { ThemeMenu } from './components/ThemeMenu';
import { PortfolioModal } from './components/TodoCells';
import { ScheduleView } from './components/ScheduleView';
import {
  todoOn,
  clashes,
  openClash,
  compact,
  cookieWarning,
  data,
  loadError,
  modal,
  query,
  scale,
  scheduleView,
  setCompact,
  setSidebar,
  sidebarOpen,
  toast,
  visible,
} from './state/store';

function closeSidebar() {
  setSidebar(false);
  document.getElementById('filter-toggle')?.focus();
}

/** 觸控滑動開關側欄：從左緣往右滑開啟，在側欄上往左滑關閉 */
function useSidebarSwipe() {
  useEffect(() => {
    let x0 = 0;
    let y0 = 0;
    let fromEdge = false;
    let onPanel = false;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      x0 = t.clientX;
      y0 = t.clientY;
      fromEdge = x0 < 28;
      onPanel = !!(e.target as HTMLElement).closest('.filters');
    };
    const end = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const dx = t.clientX - x0;
      const dy = Math.abs(t.clientY - y0);
      if (Math.abs(dx) < 60 || dy > Math.abs(dx) * 0.6) return;
      if (dx > 0 && fromEdge && !sidebarOpen.value) setSidebar(true);
      else if (dx < 0 && onPanel && sidebarOpen.value) closeSidebar();
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchend', end);
    };
  }, []);
}

function ClashButton() {
  const list = clashes.value.list;
  if (!list.length) return null;
  const sure = list.some((c) => c.sure);
  return (
    <button
      type="button"
      class={`btn clash-btn${sure ? ' sure' : ''}`}
      onClick={() => openClash()}
      aria-label={`考試撞期 ${list.length} 組`}
      title="考試撞期"
    >
      撞期 <span class="num">{list.length}</span>
    </button>
  );
}

function TopBar() {
  return (
    <header class="topbar">
      <button
        type="button"
        id="filter-toggle"
        class={`icon-btn${sidebarOpen.value ? ' on' : ''}`}
        onClick={() => setSidebar(!sidebarOpen.value)}
        aria-label={sidebarOpen.value ? '收合篩選側欄' : '開啟篩選側欄'}
        aria-expanded={sidebarOpen.value}
        aria-controls="filter-panel"
        title="篩選"
      >
        <Icon name="sidebar" />
      </button>
      <h1 class="title">特殊選才時程</h1>
      <label class="search">
        <Icon name="search" size={16} />
        <input
          id="program-search"
          type="search"
          placeholder="搜尋學校或系所"
          value={query.value}
          onInput={(e) => (query.value = (e.target as HTMLInputElement).value)}
          aria-label="搜尋學校或系所"
        />
      </label>
      <div class="actions">
        <ClashButton />
        {!sidebarOpen.value && (
          <button
            type="button"
            class={`icon-btn${todoOn.value ? ' on' : ''}`}
            aria-pressed={todoOn.value}
            aria-label="待辦事項"
            title="待辦事項"
            onClick={() => (todoOn.value = !todoOn.value)}
          >
            <Icon name="todo" />
          </button>
        )}
        {scheduleView.value === 'timeline' && (
          <>
            <button
              type="button"
              class={`icon-btn${compact.value ? ' on' : ''}`}
              aria-pressed={compact.value}
              aria-label="濃縮模式"
              title="濃縮模式"
              onClick={() => setCompact(!compact.value)}
            >
              <Icon name="compact" />
            </button>
            <button type="button" class="btn today-btn" onClick={() => window.dispatchEvent(new Event('sag:today'))} aria-label="今天">
              <Icon name="today" size={16} />
              <span>今天</span>
            </button>
            <div class="seg" role="group" aria-label="時間刻度">
              <button type="button" aria-pressed={scale.value === 'week'} onClick={() => (scale.value = 'week')}>
                週
              </button>
              <button type="button" aria-pressed={scale.value === 'month'} onClick={() => (scale.value = 'month')}>
                月
              </button>
            </div>
          </>
        )}
        <button type="button" class="icon-btn wide-only" onClick={() => (modal.value = 'fees')} aria-label="報名費計算" title="報名費計算">
          <Icon name="calculator" />
        </button>
        <button type="button" class="icon-btn wide-only" onClick={() => (modal.value = 'calendar')} aria-label="同步行事曆" title="同步行事曆">
          <Icon name="calendar" />
        </button>
        <div class="wide-only">
          <ThemeMenu />
        </div>
        <button type="button" class="icon-btn wide-only" onClick={() => (modal.value = 'settings')} aria-label="設定" title="設定">
          <Icon name="gear" />
        </button>
        <MoreMenu />
      </div>
    </header>
  );
}

export function App() {
  useSidebarSwipe();
  if (loadError.value) {
    return (
      <div class="fatal">
        <h1>資料載入失敗</h1>
        <p>{loadError.value}</p>
        <button type="button" class="btn primary" onClick={() => location.reload()}>
          重新載入
        </button>
      </div>
    );
  }
  if (!data.value) return <div class="loading">載入中</div>;
  return (
    <div class="app">
      <TopBar />
      {cookieWarning.value && <div class="banner">瀏覽器無法保存完整設定，請匯出私人JSON備份。</div>}
      <div class="main">
        <FilterPanel onClose={closeSidebar} />
        {sidebarOpen.value && <div class="scrim" onClick={closeSidebar} />}
        <div class="chart" aria-label={`共 ${visible.value.length} 個系所`}>
          <ScheduleView />
        </div>
      </div>
      <Planner />{!plannerView.value&&<LinksModal />}
      {!plannerView.value&&<PortfolioModal />}
      {!plannerView.value&&<DetailDrawer />}
      {!plannerView.value && modal.value === 'calendar' && <CalendarModal />}
      {!plannerView.value && modal.value === 'settings' && <SettingsModal />}
      {!plannerView.value && modal.value === 'fees' && <FeeCalculator />}
      {!plannerView.value && modal.value === 'clash' && <ClashModal />}
      {toast.value && (
        <div class={`toast${toast.value.tone ? ` toast-${toast.value.tone}` : ''}`} role="status">
          {toast.value.text}
        </div>
      )}
    </div>
  );
}
