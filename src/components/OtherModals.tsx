import { useSignal } from '@preact/signals';
import { clearCookie, defaultSettings, deserialize, serialize } from '../state/persist';
import { applySettings, byId, clashDaily, currentSettings, detailId, meta, modal, showToast } from '../state/store';
import { formatUtc8 } from '../lib/dates';
import { PHASE_LABEL, PHASES } from '../types';
import { Modal } from './Modal';

const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/edit?gid=118750433#gid=118750433';

export const fmtTime = (iso: string) => `${formatUtc8(iso)}（UTC+8）`;

export function applySettingsString(raw: string) {
  applySettings(deserialize(raw), null);
}

function Changes() {
  const log = (meta.value?.changelog ?? []).filter((c) => Date.now() - Date.parse(c.at) < 7 * 864e5);
  if (!log.length) return <p class="muted small">近 7 天沒有資料異動。</p>;
  return (
    <ul class="changes">
      {log.slice(0, 50).map((c, i) => (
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
  );
}

export function SettingsModal() {
  const code = useSignal('');
  const m = meta.value;
  const url = `${location.origin}${import.meta.env.BASE_URL}#s=${serialize(currentSettings())}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製設定連結', 'ok');
    } catch {
      showToast('無法複製，請手動選取', 'error');
    }
  };
  return (
    <Modal title="設定與資訊" onClose={() => (modal.value = null)}>
      <div class="settings">
        <h3>圖例</h3>
        <div class="legend">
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
        </div>

        <h3>通知</h3>
        <label class="f-opt f-toggle">
          <input type="checkbox" checked={clashDaily.value} onChange={() => (clashDaily.value = !clashDaily.value)} />
          <span>每日撞期通知</span>
        </label>

        <h3>近 7 天資料異動</h3>
        <Changes />

        <h3>換裝置</h3>
        <div class="copy-row">
          <input type="text" readOnly value={url} onFocus={(e) => (e.target as HTMLInputElement).select()} />
          <button type="button" class="btn" onClick={copy}>
            複製
          </button>
        </div>
        <div class="copy-row">
          <input
            type="text"
            placeholder="貼上設定連結以匯入"
            value={code.value}
            onInput={(e) => (code.value = (e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            class="btn"
            disabled={!code.value.trim()}
            onClick={() => {
              const raw = code.value.includes('#s=') ? code.value.split('#s=')[1] : code.value;
              applySettingsString(decodeURIComponent(raw.trim()));
              showToast('已匯入設定', 'ok');
              modal.value = null;
            }}
          >
            匯入
          </button>
        </div>
        <button
          type="button"
          class="btn danger"
          onClick={() => {
            if (!confirm('確定清除所有條件、個別調整與主題設定？')) return;
            clearCookie();
            applySettings(defaultSettings(), null);
            showToast('已清除設定', 'ok');
            modal.value = null;
          }}
        >
          清除所有設定
        </button>

        <h3>資料來源</h3>
        <p class="small">
          <a href={`${import.meta.env.BASE_URL}list.html`}>全部校系時程一覽</a>
        </p>
        <p class="small">
          <a href={SHEET_URL} target="_blank" rel="noopener noreferrer">
            整理試算表
          </a>
          、
          <a href="https://srecruit.moe.edu.tw/" target="_blank" rel="noopener noreferrer">
            教育部大學辦理特殊選才招生網站
          </a>
          。日期以各校簡章為準。
          {m && (
            <>
              <br />
              <span class="muted">最後更新 {fmtTime(m.changedAt)}</span>
            </>
          )}
        </p>
      </div>
    </Modal>
  );
}
