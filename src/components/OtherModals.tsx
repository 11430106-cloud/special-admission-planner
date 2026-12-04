import { useSignal } from '@preact/signals';
import { byId, clashDaily, detailId, exportPlanner, importPlanner, importSettings, meta, modal, resetSettings, showToast } from '../state/store';
import { formatUtc8 } from '../lib/dates';
import { Modal } from './Modal';

const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/edit?gid=118750433#gid=118750433';

export const fmtTime = (iso: string) => `${formatUtc8(iso)}（UTC+8）`;

export function applySettingsString(raw: string) {
  importSettings(raw);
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
  const url = `${location.origin}${import.meta.env.BASE_URL}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製網站連結', 'ok');
    } catch {
      showToast('無法複製，請手動選取', 'error');
    }
  };
  return (
    <Modal title="設定" onClose={() => (modal.value = null)}>
      <div class="settings">
        <label class="f-opt f-toggle">
          <input type="checkbox" checked={clashDaily.value} onChange={() => (clashDaily.value = !clashDaily.value)} />
          <span>每日撞期通知</span>
        </label>

        <h3>近 7 天資料異動</h3>
        <Changes />

        <h3>分享與備份</h3>
        <button class="btn" onClick={()=>{const blob=new Blob([exportPlanner()],{type:'application/json'});const a=document.createElement('a');const u=URL.createObjectURL(blob);a.href=u;a.download='special-admission-planner-116.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}}>匯出私人備份</button>
        <label>匯入私人備份<input type="file" accept="application/json,.json" onChange={async e=>{const f=e.currentTarget.files?.[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('檔案超過5MiB');const raw=await f.text();if(confirm('完整取代目前選校、材料、備註與進度？建議先匯出目前備份。')){importPlanner(raw);showToast('已還原備份','ok');}}catch(err){showToast(String(err),'error');}}}/></label>
        <p class="small muted">資料保存在此瀏覽器。私人備份含材料連結、備註及進度，請自行保管。</p>
        <div class="copy-row">
          <input type="text" aria-label="設定連結" readOnly value={url} onFocus={(e) => (e.target as HTMLInputElement).select()} />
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
              try {
                applySettingsString(code.value);
                showToast('已匯入設定', 'ok');
                modal.value = null;
              } catch {
                showToast('匯入失敗，請確認設定連結完整且瀏覽器允許儲存。', 'error');
              }
            }}
          >
            匯入
          </button>
        </div>
        <button
          type="button"
          class="btn danger"
          onClick={() => {
            if (!confirm('確定清除觀察清單、待辦進度、備審連結、自訂報名費與顯示設定？')) return;
            const cleared = resetSettings();
            showToast(cleared ? '已清除設定' : '部分設定無法清除，請確認瀏覽器的儲存權限。', cleared ? 'ok' : 'error');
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
              <span class="muted">最近核對 {fmtTime(m.checkedAt)}</span>
              <br />
              <span class="muted">資料異動 {fmtTime(m.changedAt)}</span>
            </>
          )}
        </p>
      </div>
    </Modal>
  );
}
