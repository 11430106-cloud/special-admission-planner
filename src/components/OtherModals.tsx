import { useSignal } from '@preact/signals';
import { clearCookie, deserialize, serialize } from '../state/persist';
import { emptySelection } from '../state/filter';
import {
  byId,
  calendarId,
  detailId,
  favorites,
  filters,
  meta,
  modal,
  scale,
  showToast,
  theme,
  view,
} from '../state/store';
import { Modal } from './Modal';

const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));

export { fmtTime };

export function ChangelogModal() {
  const log = meta.value?.changelog ?? [];
  const recent = log.filter((c) => Date.now() - Date.parse(c.at) < 7 * 864e5);
  const list = recent.length ? recent : log.slice(0, 50);
  return (
    <Modal title="最近異動" onClose={() => (modal.value = null)} wide>
      {list.length === 0 ? (
        <p class="muted">近 30 天沒有資料異動。</p>
      ) : (
        <ul class="changes">
          {list.map((c, i) => (
            <li key={i} class={`chg chg-${c.kind}`}>
              <div class="chg-head">
                <span class="chg-kind">{c.kind === 'added' ? '新增' : c.kind === 'removed' ? '移除' : '變更'}</span>
                {byId.value.has(c.id) ? (
                  <button
                    type="button"
                    class="link-like"
                    onClick={() => {
                      modal.value = null;
                      detailId.value = c.id;
                    }}
                  >
                    {c.school} {c.deptDisplay}
                  </button>
                ) : (
                  <span>
                    {c.school} {c.deptDisplay}
                  </span>
                )}
                <time class="muted small">{fmtTime(c.at)}</time>
              </div>
              {c.fields && (
                <ul class="chg-fields">
                  {c.fields.map((f) => (
                    <li key={f.field}>
                      {f.field}：<del>{f.from}</del> → <ins>{f.to}</ins>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

const currentSettings = () =>
  serialize({
    sel: filters.value.sel,
    showNotOffered: filters.value.showNotOffered,
    favorites: favorites.value,
    view: view.value,
    theme: theme.value,
    scale: scale.value,
    calendarId: calendarId.value,
  });

export function applySettingsString(raw: string) {
  const s = deserialize(raw);
  const valid = s.favorites.filter((id) => byId.value.has(id));
  filters.value = { sel: s.sel, showNotOffered: s.showNotOffered };
  favorites.value = valid;
  view.value = valid.length ? s.view : 'all';
  theme.value = s.theme;
  if (s.scale) scale.value = s.scale;
}

export function SettingsModal() {
  const code = useSignal('');
  const url = `${location.origin}${import.meta.env.BASE_URL}#s=${currentSettings()}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製設定連結', 'ok');
    } catch {
      showToast('無法複製，請手動選取', 'error');
    }
  };
  return (
    <Modal title="設定" onClose={() => (modal.value = null)}>
      <div class="settings">
        <p class="small muted">設定（篩選、關注、主題）存在這個瀏覽器的 cookie 中。要換裝置時，用下方連結帶過去。</p>
        <h3>匯出設定</h3>
        <div class="copy-row">
          <input type="text" readOnly value={url} onFocus={(e) => (e.target as HTMLInputElement).select()} />
          <button type="button" class="btn" onClick={copy}>
            複製
          </button>
        </div>
        <h3>匯入設定</h3>
        <div class="copy-row">
          <input
            type="text"
            placeholder="貼上設定連結"
            value={code.value}
            onInput={(e) => (code.value = (e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            class="btn"
            disabled={!code.value.trim()}
            onClick={() => {
              const raw = code.value.includes('#s=') ? code.value.split('#s=')[1] : code.value;
              applySettingsString(raw.trim());
              showToast('已匯入設定', 'ok');
              modal.value = null;
            }}
          >
            匯入
          </button>
        </div>
        <h3>清除</h3>
        <button
          type="button"
          class="btn danger"
          onClick={() => {
            if (!confirm('確定清除所有篩選、關注與主題設定？')) return;
            clearCookie();
            filters.value = { sel: emptySelection(), showNotOffered: false };
            favorites.value = [];
            view.value = 'all';
            theme.value = 'system';
            calendarId.value = null;
            showToast('已清除設定', 'ok');
            modal.value = null;
          }}
        >
          清除所有設定
        </button>
      </div>
    </Modal>
  );
}
