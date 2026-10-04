import { render } from 'preact';
import { App } from './App';
import { applySettingsString } from './components/OtherModals';
import { data, hydrate, loadError, meta, showToast } from './state/store';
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
    hydrate(file, metaJson);
    meta.value = metaJson;
    data.value = file;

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

render(<App />, document.getElementById('app')!);
load();
