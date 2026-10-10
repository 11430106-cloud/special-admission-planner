import { render } from 'preact';
import { App } from './App';
import { applySettingsString } from './components/OtherModals';
import { data, fees, hydrate, loadError, meta, showToast } from './state/store';
import type { FeesFile } from './lib/fees';
import type { Meta, ProgramsFile } from './types';
import './styles/main.css';

async function load() {
  const base = import.meta.env.BASE_URL;
  try {
    const [p, m] = await Promise.all([
      fetch(`${base}data/programs.json`, { cache: 'no-cache' }),
      fetch(`${base}data/meta.json`, { cache: 'no-cache' }),
    ]);
    if (!p.ok) throw new Error(`programs.json HTTP ${p.status}`);
    const file = (await p.json()) as ProgramsFile;
    const metaJson = m.ok ? ((await m.json()) as Meta) : null;
    meta.value = metaJson;
    // 報名費資料非必要，載入失敗時計算機顯示「未公告」
    fetch(`${base}data/fees.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<FeesFile>) : null))
      .then((f) => (fees.value = f))
      .catch(() => {});
    data.value = file;
    hydrate(metaJson);

    const hash = location.hash;
    if (hash.startsWith('#s=')) {
      history.replaceState(null, '', location.pathname + location.search);
      if (confirm('要用連結中的設定覆蓋目前的設定嗎？')) {
        applySettingsString(decodeURIComponent(hash.slice(3)));
        showToast('已套用設定', 'ok');
      }
    }
  } catch (e) {
    loadError.value = (e as Error).message;
  }
}

const root = document.getElementById('app')!;
// 移除給搜尋引擎與未執行 JavaScript 時看的靜態內容
root.textContent = '';
render(<App />, root);
load();
