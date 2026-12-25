import {previewSettings} from './state/store';
import { loadRequirements } from './preparation/requirements';
import { render } from 'preact';
import { App } from './App';
import { applySettingsString } from './components/OtherModals';
import { byId, data, fees, hydrate, loadError, meta, showToast } from './state/store';
import type { FeesFile } from './lib/fees';
import type { Meta, ProgramsFile } from './types';
import { startCalendar } from './calendar/link';
import { startSync } from './state/sync';
import './styles/main.css';

async function load() {
  const base = import.meta.env.BASE_URL;
  try {
    const [p, m] = await Promise.all([
      fetch(`${base}data/programs.json`, { cache: 'no-cache' }),
      fetch(`${base}data/meta.json`, { cache: 'no-cache' })
        .then((r) => r.ok ? r.json() as Promise<Meta> : null)
        .catch(() => null),
    ]);
    if (!p.ok) throw new Error(`programs.json HTTP ${p.status}`);
    const file = (await p.json()) as ProgramsFile;
    const metaJson = m;
    meta.value = metaJson;
    // 報名費資料非必要，載入失敗時計算機顯示「未公告」
    fetch(`${base}data/fees.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<FeesFile>) : null))
      .then((f) => (fees.value = f))
      .catch(() => {});
    data.value = file;
    await hydrate(metaJson);
    void loadRequirements(byId.value);
    startCalendar();
    startSync();

    const hash = location.hash;
    if (hash.startsWith('#s=')) {
      history.replaceState(null, '', location.pathname + location.search);
      try {
        if (confirm(previewSettings(hash)+' 確認匯入？')) {
          await applySettingsString(hash);
          showToast('已套用設定', 'ok');
        }
      }catch(e){showToast((e as Error).message,'error');}
    }
  } catch (e) {
    loadError.value = (e as Error).message;
  }
}

const root = document.getElementById('app')!;
// 移除給搜尋引擎與未執行 JavaScript 時看的靜態內容
root.textContent = '';
if(window.top!==window.self){
  const link=document.createElement('a');
  link.href=new URL(import.meta.env.BASE_URL,location.origin).href;
  link.target='_blank';link.rel='noopener noreferrer';
  link.textContent='在新分頁開啟網站';
  root.append(link);
}else{
  render(<App />, root);
  void load();
}
