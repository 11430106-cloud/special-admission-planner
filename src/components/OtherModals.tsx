import { readEditorDraft } from '../preparation/draft';
import {preparation} from '../state/store';
import {previewSettings} from '../state/store';
import { openPlanner, restoredDraft } from '../preparation/route';
import { parseJson } from '../state/profile';
import { perform, setClashDaily } from '../state/store';
import {
  withProfileLock,
  previewPlanner,
  exportPending,
  downloadLegacyRaw,
  externalUpdate,
} from '../state/store';
import { useSignal } from '@preact/signals';
import {
  byId,
  clashDaily,
  detailId,
  exportPlanner,
  importPlanner,
  importSettings,
  meta,
  modal,
  resetSettings,
  showToast,
  undoPlan,
  undoPoint,
} from '../state/store';
import { formatUtc8 } from '../lib/dates';
import { Modal } from './Modal';
import { downloadJson } from '../lib/download';
import { account, restorePrevious, signOut, syncError } from '../state/sync';

const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/edit?gid=118750433#gid=118750433';

export const fmtTime = (iso: string) => `${formatUtc8(iso)}（UTC+8）`;

export async function applySettingsString(raw: string) {
  await withProfileLock(() => importSettings(raw));
}

function Changes() {
  const log = (meta.value?.changelog ?? []).filter(
    (c) => Date.now() - Date.parse(c.at) < 7 * 864e5,
  );
  if (!log.length) return <p class="muted small">近 7 天沒有資料異動。</p>;
  return (
    <ul class="changes">
      {log.slice(0, 50).map((c, i) => (
        <li key={i} class={`chg chg-${c.kind}`}>
          <div class="chg-head">
            <span class="chg-kind">
              {c.kind === 'added'
                ? '新增'
                : c.kind === 'removed'
                  ? '移除'
                  : '變更'}
            </span>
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
  const error = useSignal('');
  const pending = useSignal(false);
  const incoming = useSignal('');
  const summary = useSignal('');
  const download = (raw: string, name = 'special-admission-planner-116') =>
    downloadJson(raw, name);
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
        {account.value && (
          <div class="account-row">
            <span>{account.value.name}</span>
            <button
              type="button"
              class="btn"
              onClick={() =>
                void signOut().catch((e) =>
                  showToast((e as Error).message, 'error'),
                )
              }
            >
              登出
            </button>
          </div>
        )}
        {syncError.value && <p role="alert">同步失敗：{syncError.value}</p>}
        <label class="f-opt f-toggle">
          <input
            type="checkbox"
            checked={clashDaily.value}
            onChange={() => {
              void perform(() => setClashDaily(!clashDaily.peek()));
            }}
          />
          <span>每日撞期通知</span>
        </label>

        <h3>近 7 天資料異動</h3>
        <Changes />

        <h3>分享與備份</h3>
        {error.value && <p role="alert">{error.value}</p>}
        {(undoPoint.value || account.value) && (
          <button
            class="btn"
            disabled={pending.value}
            onClick={async () => {
              pending.value = true;
              try {
                if (!(await withProfileLock(undoPlan))) {
                  if (!account.peek()) throw Error('之後又改過內容，沒有復原');
                  await restorePrevious();
                }
                showToast('已復原', 'ok');
                modal.value = null;
              } catch (e) {
                error.value = (e as Error).message;
              } finally {
                pending.value = false;
              }
            }}
          >
            復原到前一版
          </button>
        )}
        <button class="btn" onClick={() => download(exportPlanner())}>
          匯出私人備份
        </button>
        <button
          class="btn"
          onClick={() => download(exportPending(), 'planner-pending')}
        >
          下載待保存備份
        </button>
        {externalUpdate.value && (
          <>
            <p role="alert">其他分頁有修改，請保存目前草稿後重新載入。</p>
            <button
              class="btn"
              onClick={() =>
                download(downloadLegacyRaw(), 'planner-legacy-raw')
              }
            >
              下載舊版分頁資料
            </button>
          </>
        )}
        <label>
          匯入私人備份
          <input
            type="file"
            accept="application/json,.json"
            disabled={pending.value}
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              try {
                if (f.size > 5 * 1024 * 1024) throw Error('檔案超過5MiB');
                const raw = await f.text();
                const parsed = parseJson(raw);
                if (parsed?.kind === 'editor-draft') {
                  const clean = readEditorDraft(
                    parsed, new Set(byId.peek().keys()), preparation.peek().materials,
                  );
                  modal.value = null;
                  openPlanner(clean.programId);
                  restoredDraft.value = clean;
                  return;
                }
                const preview = previewPlanner(raw);
                incoming.value = raw;
                summary.value = `116學年度：${preview.watched}個觀察校系、${preview.materials}份資料、${preview.items}個項目、${preview.unresolved}筆待對應紀錄。完整取代目前資料，日曆連線會清空。`;
                error.value = '';
              } catch (err) {
                error.value = (err as Error).message;
              }
            }}
          />
        </label>
        {incoming.value && (
          <section>
            <p>{summary.value}</p>
            <button
              class="btn primary"
              disabled={pending.value}
              onClick={async () => {
                pending.value = true;
                try {
                  await withProfileLock(() => importPlanner(incoming.peek()));
                  incoming.value = '';
                  showToast('已還原備份', 'ok');
                } catch (e) {
                  error.value = (e as Error).message;
                } finally {
                  pending.value = false;
                }
              }}
            >
              確認還原
            </button>{' '}
            <button
              class="btn"
              disabled={pending.value}
              onClick={() => (incoming.value = '')}
            >
              取消
            </button>
          </section>
        )}
        <p class="small muted">
          {!account.value && '資料保存在此瀏覽器。'}私人備份含資料連結、備註及進度，請自行保管。
        </p>
        <div class="copy-row">
          <input
            type="text"
            aria-label="網站連結"
            readOnly
            value={url}
            onFocus={(e) => (e.target as HTMLInputElement).select()}
          />
          <button type="button" class="btn" onClick={copy}>
            複製
          </button>
        </div>
        <div class="copy-row">
          <input
            type="text"
            placeholder="貼上舊版設定連結或設定字串"
            value={code.value}
            onInput={(e) => (code.value = (e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            class="btn"
            disabled={!code.value.trim()}
            onClick={async () => {
              try {
                if (
                  !confirm(
                    previewSettings(code.value)+' 確認匯入？',
                  )
                )
                  return;
                await applySettingsString(code.value);
                showToast('已匯入設定', 'ok');
                modal.value = null;
              } catch (e) {
                error.value = (e as Error).message;
              }
            }}
          >
            匯入
          </button>
        </div>
        <button
          type="button"
          class="btn danger"
          onClick={async () => {
            if (
              !confirm(
                '確定清除觀察清單、待辦進度、備審連結、自訂報名費與顯示設定？',
              )
            )
              return;
            const cleared = await withProfileLock(resetSettings);
            showToast(
              cleared
                ? '已清除設定'
                : '部分設定無法清除，請確認瀏覽器的儲存權限。',
              cleared ? 'ok' : 'error',
            );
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
          <a
            href="https://srecruit.moe.edu.tw/"
            target="_blank"
            rel="noopener noreferrer"
          >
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
