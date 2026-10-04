import { CalendarModal } from './components/CalendarModal';
import { DetailDrawer } from './components/DetailDrawer';
import { FilterPanel } from './components/FilterPanel';
import { Icon } from './components/Icon';
import { LinksModal } from './components/LinksModal';
import { ChangelogModal, fmtTime, SettingsModal } from './components/OtherModals';
import { ThemeMenu } from './components/ThemeMenu';
import { Gantt } from './gantt/Gantt';
import { hasAnyFilter } from './state/filter';
import {
  cookieWarning,
  data,
  favorites,
  filterOpen,
  filters,
  loadError,
  meta,
  missingFavorites,
  modal,
  query,
  scale,
  sortKey,
  toast,
  view,
  visible,
  type SortKey,
} from './state/store';
import { PHASE_LABEL, PHASES } from './types';

const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/edit?gid=118750433#gid=118750433';

function Header() {
  const m = meta.value;
  const recent = (m?.changelog ?? []).filter((c) => Date.now() - Date.parse(c.at) < 7 * 864e5).length;
  return (
    <header class="app-head">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div>
          <h1>116 特殊選才時程</h1>
          {m && (
            <p class="updated">
              資料更新 {fmtTime(m.changedAt)}
              <span class="hide-narrow">・檢查 {fmtTime(m.checkedAt)}</span>
            </p>
          )}
        </div>
      </div>
      <div class="head-actions">
        <button type="button" class="btn" onClick={() => (modal.value = 'changelog')}>
          <Icon name="history" />
          <span class="hide-narrow">最近異動</span>
          {recent > 0 && <span class="pill">{recent}</span>}
        </button>
        <ThemeMenu />
        <button type="button" class="icon-btn" onClick={() => (modal.value = 'settings')} aria-label="設定">
          <Icon name="gear" />
        </button>
      </div>
    </header>
  );
}

function Toolbar() {
  const favCount = favorites.value.length;
  const filterCount = Object.values(filters.value.sel).reduce((n, a) => n + a.length, 0);
  return (
    <div class="toolbar">
      <div class="seg" role="group" aria-label="檢視">
        <button type="button" aria-pressed={view.value === 'all'} onClick={() => (view.value = 'all')}>
          全部
        </button>
        <button type="button" aria-pressed={view.value === 'favorites'} onClick={() => (view.value = 'favorites')}>
          我的關注 <span class="pill">{favCount}</span>
        </button>
      </div>
      <button
        type="button"
        class={`btn only-narrow${hasAnyFilter(filters.value) ? ' active' : ''}`}
        onClick={() => (filterOpen.value = true)}
      >
        <Icon name="filter" /> 篩選{filterCount > 0 && <span class="pill">{filterCount}</span>}
      </button>
      <label class="search">
        <Icon name="search" />
        <input
          type="search"
          placeholder="搜尋學校或系所，例：師大資工"
          value={query.value}
          onInput={(e) => (query.value = (e.target as HTMLInputElement).value)}
          aria-label="搜尋學校或系所"
        />
      </label>
      <select
        class="select"
        value={sortKey.value}
        onChange={(e) => (sortKey.value = (e.target as HTMLSelectElement).value as SortKey)}
        aria-label="排序"
      >
        <option value="urgency">依最近截止排序</option>
        <option value="register">依報名開始排序</option>
        <option value="school">依學校排序</option>
      </select>
      <div class="seg" role="group" aria-label="時間刻度">
        <button type="button" aria-pressed={scale.value === 'week'} onClick={() => (scale.value = 'week')}>
          週
        </button>
        <button type="button" aria-pressed={scale.value === 'month'} onClick={() => (scale.value = 'month')}>
          月
        </button>
      </div>
      <button type="button" class="btn" onClick={() => window.dispatchEvent(new Event('sag:today'))}>
        <Icon name="today" /> <span>今天</span>
      </button>
      <button type="button" class="btn primary" onClick={() => (modal.value = 'calendar')}>
        <Icon name="calendar" /> <span class="hide-narrow">同步行事曆</span>
      </button>
    </div>
  );
}

function Legend() {
  return (
    <div class="legend" aria-label="圖例">
      {PHASES.map((k) => (
        <span key={k} class="legend-item">
          <i class={`mk mk-${k}`} />
          {PHASE_LABEL[k]}
        </span>
      ))}
      <span class="legend-item">
        <i class="mk mk-register tentative" />
        暫定
      </span>
      <span class="legend-item">
        <i class="mk mk-today" />
        今天
      </span>
      <span class="legend-count">共 {visible.value.length} 筆</span>
    </div>
  );
}

function Banners() {
  const miss = missingFavorites.value;
  return (
    <>
      {cookieWarning.value && <div class="banner">瀏覽器停用了 cookie，設定將無法保存。</div>}
      {miss.length > 0 && (
        <div class="banner">
          有 {miss.length} 個關注的系所已不在最新資料中，已自動移除。
          <button type="button" class="link-like" onClick={() => (missingFavorites.value = [])}>
            知道了
          </button>
        </div>
      )}
    </>
  );
}

export function App() {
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
  if (!data.value) return <div class="loading">載入中…</div>;
  return (
    <div class="app">
      <Header />
      <Banners />
      <Toolbar />
      <div class="main">
        <FilterPanel />
        {filterOpen.value && <div class="scrim only-narrow" onClick={() => (filterOpen.value = false)} />}
        <div class="chart">
          <Legend />
          <Gantt />
        </div>
      </div>
      <footer class="app-foot">
        日期以各校招生簡章為準。資料來源：
        <a href={SHEET_URL} target="_blank" rel="noopener noreferrer">
          整理試算表
        </a>
        、
        <a href="https://srecruit.moe.edu.tw/" target="_blank" rel="noopener noreferrer">
          教育部大學辦理特殊選才招生網站
        </a>
        ，每日自動同步。
      </footer>
      <LinksModal />
      <DetailDrawer />
      {modal.value === 'calendar' && <CalendarModal />}
      {modal.value === 'changelog' && <ChangelogModal />}
      {modal.value === 'settings' && <SettingsModal />}
      {toast.value && (
        <div class={`toast${toast.value.tone ? ` toast-${toast.value.tone}` : ''}`} role="status">
          {toast.value.text}
        </div>
      )}
    </div>
  );
}
