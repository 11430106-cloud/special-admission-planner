import type { EditorDraft } from '../preparation/draft';
import type {ComponentChildren} from 'preact';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import {
  preparation,
  commitPreparation,
  watched,
  portfolio,
  showToast,
  fees,
  identity,
  feeOverrides,
  droppedPrograms,
  recovery,
  storageError,
  withProfileLock,
  legacyUnresolved,
} from '../state/store';
import {
  applicationKey,
  taskRows,
  validUrl,
  initializeRequirements,
  completion,
  requirementChanged,
  snapshot,
  type Item,
  type Status,
} from '../preparation/model';
import { categories, type Category, type Source } from '../preparation/types';
import { requirements, requirementsStatus } from '../preparation/requirements';
import {
  plannerView,
  plannerProgram,
  plannerItem,
  plannerDirty,
  plannerFocus,
  restoredDraft,
} from '../preparation/route';
import { computeFees, formatNtd, type ProgramFee } from '../lib/fees';
import { formatDateValue } from '../lib/parse';
import { Modal } from './Modal';
const labels: Record<Status, string> = {
  todo: '未開始',
  preparing: '準備中',
  ready: '已備妥',
  submitted: '已送出',
};
const reviewLabels = {
  verified: '已核對',
  pending: '待核對',
  conflict: '來源有差異',
  'not-applicable': '不適用',
};
const requirementLabels = {
  required: '必繳',
  optional: '選繳',
  conditional: '依條件繳交',
  unknown: '待確認',
};
function Sources({ sources }: { sources: Source[] }) {
  return (
    <>
      {sources.map((s) => (
        <a
          key={s.url + s.pageOrSection}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {s.title} {s.pageOrSection}（核對 {s.checkedAt.slice(0, 10)}）
        </a>
      ))}
    </>
  );
}
function Fee({ value }: { value: ProgramFee | undefined }) {
  return (
    <>
      {value?.payable == null ? '待確認' : formatNtd(value.payable)}
      {value?.overLimit && <p role="alert">超過限報 {value.maxDepts} 系</p>}
      {value?.estimated && <p>優待金額為估算</p>}
      {value?.overridden && <p>自填費用</p>}
      {value?.payableStage2 != null && (
        <p>第二階段 {formatNtd(value.payableStage2)}</p>
      )}
      {value?.source && (
        <a href={value.source} target="_blank" rel="noopener noreferrer">
          費用來源
        </a>
      )}
    </>
  );
}
function TaskGroup({label,completed,children}:{label:string;completed:boolean;children:ComponentChildren}){
  if (Array.isArray(children) && children.length === 0) return null;
  return completed ? <details><summary>{label}</summary>{children}</details> : <section><h3>{label}</h3>{children}</section>;
}
export function Planner() {
  const editorFocus=useSignal<HTMLElement|null>(null);
  const draft = useSignal<Item | null>(null),
    urls = useSignal(''),
    material = useSignal(''),
    sharedName = useSignal(''),
    sharedNote = useSignal(''),
    baseline = useSignal(''),
    pending = useSignal(false),
    error = useSignal(''),
    action = useSignal<null | (() => void)>(null),
    now = useSignal(new Date()),
    returnView = useSignal<'applications' | 'compare'>('applications'),
    returnFocus = useSignal(''),
    returnScroll = useSignal(0);
  const editorState = () => ({
      draft: draft.peek(),
      urls: urls.peek(),
      material: material.peek(),
      sharedName: sharedName.peek(),
      sharedNote: sharedNote.peek(),
    });
  const state = () => JSON.stringify(editorState());
  const dirty = !!draft.value && state() !== baseline.value;
  useEffect(() => {
    plannerDirty.value = dirty;
    return () => {
      plannerDirty.value = false;
    };
  }, [dirty]);
  useEffect(() => {
    const refresh = () => {
      now.value = new Date();
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useEffect(() => {
    if (!plannerView.value) {
      draft.value = null;
      return;
    }
    if (plannerItem.value)
      requestAnimationFrame(() =>
        document
          .getElementById(`prep-${plannerItem.peek()}`)
          ?.scrollIntoView({ block: 'center' }),
      );
  }, [plannerView.value, plannerProgram.value, plannerItem.value]);
  useEffect(() => {
    const r = restoredDraft.value;
    if (!r) return;
    draft.value = r.draft;
    material.value = r.material;
    urls.value = r.urls;
    sharedName.value = r.sharedName;
    sharedNote.value = r.sharedNote;
    baseline.value = '';
    restoredDraft.value = null;
  }, [restoredDraft.value]);
  if (!plannerView.value) return null;
  const programs = watched.value,
    p = programs.find((p) => p.id === plannerProgram.value),
    official = p ? requirements.value?.programs[applicationKey(p.id)] : null;
  const guard = (fn: () => void) => {
    if (pending.peek()) return;
    if (dirty) {
      editorFocus.value=document.activeElement as HTMLElement;
      action.value = fn;
      requestAnimationFrame(()=>{document.querySelector('.draft-confirm')?.scrollIntoView({block:'center'});document.getElementById('keep-draft')?.focus();});
      return;
    }
    fn();
  };
  const clearDraft = () => {
    draft.value = null;
    error.value = '';
    action.value = null;
  };
  const close = () =>
    guard(() => {
      clearDraft();
      plannerProgram.value = '';
      plannerView.value = null;
      requestAnimationFrame(() =>
        document.getElementById(plannerFocus.peek())?.focus(),
      );
    });
  const save = async (fn: (v: typeof preparation.value) => void) => {
    if (pending.peek()) return false;
    pending.value = true;
    error.value = '';
    try {
      await withProfileLock(() => {
        const next = structuredClone(preparation.peek());
        fn(next);
        commitPreparation(next);
      });
      return true;
    } catch (e) {
      error.value = (e as Error).message;
      return false;
    } finally {
      pending.value = false;
    }
  };
  const open = (id: string, itemId = '', focusId = '') =>
    guard(() => {
      returnView.value = plannerView.peek() ?? 'applications';
      returnFocus.value = focusId;
      returnScroll.value =
        document.querySelector('.modal-body')?.scrollTop ?? 0;
      clearDraft();
      plannerProgram.value = id;
      plannerItem.value = itemId;
    });
  const back = () =>
    guard(() => {
      clearDraft();
      plannerProgram.value = '';
      plannerView.value = returnView.peek();
      requestAnimationFrame(() => {
        const body = document.querySelector('.modal-body');
        if (body) body.scrollTop = returnScroll.peek();
        document.getElementById(returnFocus.peek())?.focus();
      });
    });
  const edit = (i?: Item, initialUrl?: string) =>
    guard(() => {
      const item = i
        ? structuredClone(i)
        : {
            id: `custom:${crypto.randomUUID()}`,
            title: '',
            materialId: null,
            status: 'todo' as Status,
            plannedDate: '',
            note: '',
            category: 'other' as Category,
            requirementId: null,
            acknowledgedRequirement: null,
            applicabilityOverride: null,
          };
      draft.value = item;
      material.value = item.materialId ?? '';
      const m = preparation.peek().materials[material.peek()];
      urls.value = initialUrl ?? m?.urls.join('\n') ?? '';
      sharedName.value = m?.title ?? '';
      sharedNote.value = m?.note ?? '';
      error.value = '';
      baseline.value = state();
      requestAnimationFrame(() =>
        document.getElementById('prep-editor-title')?.focus(),
      );
    });
  const chooseMaterial = (id: string) =>
    guard(() => {
      material.value = id;
      const m = preparation.peek().materials[id];
      urls.value = m?.urls.join('\n') ?? '';
      sharedName.value = m?.title ?? '';
      sharedNote.value = m?.note ?? '';
    });
  const all = [
      ...programs,
      ...droppedPrograms.value.filter(
        (p) => !programs.some((w) => w.id === p.id),
      ),
    ],
    feeMap = new Map(
      computeFees(all, fees.value, identity.value, feeOverrides.value).map(
        (f) => [f.id, f],
      ),
    );
  const compare = preparation.value.compareSelection
    .map((id) => programs.find((p) => p.id === id))
    .filter((p): p is (typeof programs)[number] => !!p);
  const currentItems = p
    ? Object.values(preparation.value.applications[applicationKey(p.id)] ?? {})
    : [];
  const sum = official ? completion(preparation.value, official) : null;
  return (
    <Modal
      title={
        p
          ? `${p.school} ${p.deptDisplay}${p.deptDisplay.includes(p.plan)?'':` ${p.plan}`} `
          : plannerView.value === 'compare'
            ? '校系比較'
            : '我的申請'
      }
      onClose={close}
      wide
    >
      {!draft.value && (error.value || storageError.value) && (
        <p class="notice" id="prep-error" role="alert">
          {error.value || storageError.value}
        </p>
      )}
      {recovery.value && <p role="alert">請從設定還原備份。</p>}
      {action.value && (
        <div class="draft-confirm" role="alert">
          <p>有尚未儲存的修改</p>
          <button class="btn" id="keep-draft" onClick={() => {action.value=null;requestAnimationFrame(()=>{if(editorFocus.peek()?.isConnected)editorFocus.peek()?.focus();});}}>
            繼續編輯
          </button>{' '}
          <button
            class="btn danger"
            onClick={() => {
              const next = action.peek();
              action.value = null;
              next?.();
            }}
          >
            放棄修改
          </button>
        </div>
      )}
      {p ? (
        <>
          <button class="btn" onClick={back}>
            返回
          </button>
          <details class="prep-official" open={!draft.value}>
            <summary>校方要求</summary>
            {requirementsStatus.value === 'loading' ? (
              <p>載入中…</p>
            ) : !official ? (
              <p>要求待核對</p>
            ) : (
              <>
                <p>
                  {official.coverage === 'partial'
                    ? '部分要求已核對'
                    : '要求已核對'}
                  {sum && sum.total > 0
                    ? ` · 已備妥 ${sum.done}/${sum.total}`
                    : ''}
                  {sum && sum.pending > 0 ? ` · ${sum.pending} 項待確認` : ''}
                </p>
                {official.requirements.map((r) => (
                  <article class="prep-requirement" key={r.id}>
                    <strong>
                      {r.title} · {requirementLabels[r.applicability]}
                    </strong>
                    <p>{r.specification}</p>
                    <p>
                      {reviewLabels[r.review]}
                      {r.deadline
                        ? ` · ${r.deadline.date}${r.deadline.time ? ` ${r.deadline.time}` : ''}${r.deadline.tentative ? '（暫定）' : ''}`
                        : ''}
                    </p>
                    <Sources sources={r.sources} />
                  </article>
                ))}
                <button
                  class="btn"
                  disabled={pending.value || recovery.value}
                  onClick={() =>
                    guard(() => {
                      void save((v) =>
                        Object.assign(v, initializeRequirements(v, official)),
                      );
                    })
                  }
                >
                  建立／補回校方資料清單
                </button>
              </>
            )}
            {p.links
              .filter((l) => l.category === 'brochure')
              .map((l) => (
                <a href={l.url} target="_blank" rel="noopener noreferrer">
                  {l.label || '官方簡章'}
                </a>
              ))}
          </details>
          {!!portfolio.value[p.id]?.length && (
            <section>
              <h3>既有連結</h3>
              {portfolio.value[p.id].map((u, n) => (
                <div class="prep-row">
                  {validUrl(u) ? (
                    <a href={u} target="_blank" rel="noopener noreferrer">
                      連結 {n + 1}
                    </a>
                  ) : (
                    <span>{u}（請更新網址）</span>
                  )}
                  <button
                    class="btn"
                    disabled={pending.value}
                    onClick={() =>
                      edit(
                        {
                          id: `custom:${crypto.randomUUID()}`,
                          title: '既有資料',
                          materialId: null,
                          status: 'todo',
                          plannedDate: '',
                          note: '',
                        },
                        u,
                      )
                    }
                  >
                    建立為資料
                  </button>
                </div>
              ))}
            </section>
          )}
          <section>
            <h3>我的資料</h3>
            {currentItems.filter(i=>!i.requirementId||!official?.removedRequirementIds.includes(i.requirementId)).map((i) => {
              const r = official?.requirements.find(
                  (r) => r.id === i.requirementId,
                ),
                changed = !!r && requirementChanged(i, r),
                removed =
                  !!i.requirementId &&
                  official?.removedRequirementIds.includes(i.requirementId);
              return (
                <article class="prep-row" id={`prep-${i.id}`} key={i.id}>
                  <strong>{i.title}</strong>
                  <span>{labels[i.status]}</span>
                  <span>
                    {i.plannedDate
                      ? `個人預定 ${i.plannedDate}`
                      : '預定日未設定'}
                  </span>
                  {removed && <span>原要求已取消</span>}
                  {changed && (
                    <div>
                      <p>要求已更新</p>
                      <p>
                        原規定：
                        {i.acknowledgedRequirement?.specification || '尚未確認'}
                      </p>
                      <p>
                        現行規定：{r!.specification} ·{' '}
                        {requirementLabels[r!.applicability]}
                        {r!.deadline
                          ? ` · ${r!.deadline.date} ${r!.deadline.time ?? ''}`
                          : ''}
                      </p>
                      <button
                        class="btn"
                        disabled={pending.value}
                        onClick={() =>
                          guard(() => {
                            void save(
                              (v) =>
                                (v.applications[applicationKey(p.id)][
                                  i.id
                                ].acknowledgedRequirement = snapshot(r!)),
                            );
                          })
                        }
                      >
                        已核對
                      </button>
                    </div>
                  )}
                  {i.materialId &&
                    preparation.value.materials[i.materialId]?.urls.map(
                      (u, n) =>
                        validUrl(u) ? (
                          <a href={u} target="_blank" rel="noopener noreferrer">
                            連結 {n + 1}
                          </a>
                        ) : (
                          <span>連結待修正</span>
                        ),
                    )}
                  <button
                    class="btn"
                    disabled={pending.value || recovery.value}
                    onClick={() => edit(i)}
                  >
                    編輯
                  </button>
                  <button
                    class="btn"
                    disabled={pending.value || recovery.value}
                    onClick={() =>
                      guard(() => {
                        if (confirm('刪除此校項目？'))
                          void save((v) => {
                            delete v.applications[applicationKey(p.id)][i.id];
                          });
                      })
                    }
                  >
                    刪除
                  </button>
                </article>
              );
            })}
            <button
              class="btn"
              disabled={pending.value || recovery.value}
              onClick={() => edit()}
            >
              新增資料項目
            </button>
          </section>
          {currentItems.some(i=>!!i.requirementId&&official?.removedRequirementIds.includes(i.requirementId))&&<details><summary>已取消的校方項目</summary>{currentItems.filter(i=>!!i.requirementId&&official?.removedRequirementIds.includes(i.requirementId)).map(i=><article class="prep-row"><strong>{i.title}</strong><span>{labels[i.status]}</span><button class="btn" onClick={()=>edit(i)}>編輯</button></article>)}</details>}
          {draft.value && (
            <form
              class="prep-form"
              aria-describedby={error.value ? 'prep-error' : undefined}
              onSubmit={async (e) => {
                e.preventDefault();
                if (pending.peek()) return;
                const list = urls
                  .peek()
                  .split('\n')
                  .map((u) => u.trim())
                  .filter(Boolean);
                if (list.length > 5 || list.some((u) => !validUrl(u))) {
                  error.value = '請輸入最多五個不含帳號密碼的 HTTPS 網址';
                  return;
                }
                const item = structuredClone(draft.peek()!);
                const old = material.peek()
                  ? preparation.peek().materials[material.peek()]
                  : null;
                if (
                  old &&
                  (JSON.stringify(old.urls) !== JSON.stringify(list) ||
                    old.title !== sharedName.peek() ||
                    (old.note ?? '') !== sharedNote.peek())
                ) {
                  const count = Object.values(
                    preparation.peek().applications,
                  ).filter((items) =>
                    Object.values(items).some((i) => i.materialId === old.id),
                  ).length;
                  if (
                    !confirm(`修改共用資料，會套用到 ${count} 個校系，繼續？`)
                  )
                    return;
                }
                if (
                  await save((v) => {
                    let mid = material.peek() || null;
                    if (!mid && (list.length || sharedName.peek().trim()))
                      mid = crypto.randomUUID();
                    if (mid)
                      v.materials[mid] = {
                        id: mid,
                        title: sharedName.peek().trim() || item.title,
                        urls: list,
                        academicYear: 116,
                        category: item.category ?? 'other',
                        note: sharedNote.peek(),
                        updatedAt: new Date().toISOString(),
                      };
                    v.applications[applicationKey(p.id)] ??= {};
                    v.applications[applicationKey(p.id)][item.id] = {
                      ...item,
                      materialId: mid,
                      updatedAt: new Date().toISOString(),
                    };
                  })
                ) {
                  clearDraft();
                  showToast('已儲存', 'ok');
                }
              }}
            >
              <h3>編輯資料</h3>
              <label>
                此校項目名稱
                <input
                  id="prep-editor-title"
                  required
                  maxLength={120}
                  value={draft.value.title}
                  onInput={(e) =>
                    (draft.value = {
                      ...draft.value!,
                      title: e.currentTarget.value,
                    })
                  }
                />
              </label>
              <label>
                分類
                <select
                  value={draft.value.category ?? 'other'}
                  onChange={(e) =>
                    (draft.value = {
                      ...draft.value!,
                      category: e.currentTarget.value as Category,
                    })
                  }
                >
                  {Object.entries(categories).map(([id, title]) => (
                    <option value={id}>{title}</option>
                  ))}
                </select>
              </label>
              <label>
                共用資料
                <select
                  value={material.value}
                  onChange={(e) => chooseMaterial(e.currentTarget.value)}
                >
                  <option value="">建立新資料／不關聯</option>
                  {Object.values(preparation.value.materials).map((m) => (
                    <option value={m.id}>{m.title}</option>
                  ))}
                </select>
              </label>
              <label>
                共用資料名稱
                <input
                  maxLength={120}
                  value={sharedName.value}
                  onInput={(e) => (sharedName.value = e.currentTarget.value)}
                />
              </label>
              <label>
                雲端 HTTPS 連結（每行一個，最多五個）
                <textarea
                  value={urls.value}
                  onInput={(e) => (urls.value = e.currentTarget.value)}
                />
              </label>
              <label>
                共用資料備註
                <textarea
                  maxLength={2000}
                  value={sharedNote.value}
                  onInput={(e) => (sharedNote.value = e.currentTarget.value)}
                />
              </label>
              <label>
                此校進度
                <select
                  value={draft.value.status}
                  onChange={(e) =>
                    (draft.value = {
                      ...draft.value!,
                      status: e.currentTarget.value as Status,
                    })
                  }
                >
                  {Object.entries(labels).map(([id, title]) => (
                    <option value={id}>{title}</option>
                  ))}
                </select>
              </label>
              {draft.value.requirementId &&
                official?.requirements.find(
                  (r) => r.id === draft.value!.requirementId,
                )?.applicability === 'conditional' && (
                  <label>
                    是否適用
                    <select
                      value={draft.value.applicabilityOverride ?? ''}
                      onChange={(e) =>
                        (draft.value = {
                          ...draft.value!,
                          applicabilityOverride:
                            (e.currentTarget.value as
                              'applies' | 'does-not-apply') || null,
                        })
                      }
                    >
                      <option value="">待確認</option>
                      <option value="applies">適用</option>
                      <option value="does-not-apply">不適用</option>
                    </select>
                  </label>
                )}
              <label>
                個人預定完成日
                <input
                  type="date"
                  value={draft.value.plannedDate}
                  onInput={(e) =>
                    (draft.value = {
                      ...draft.value!,
                      plannedDate: e.currentTarget.value,
                    })
                  }
                />
              </label>
              <label>
                此校備註
                <textarea
                  maxLength={2000}
                  value={draft.value.note}
                  onInput={(e) =>
                    (draft.value = {
                      ...draft.value!,
                      note: e.currentTarget.value,
                    })
                  }
                />
              </label>
              {(error.value||storageError.value)&&<p class="notice" id="prep-error" role="alert">{error.value||storageError.value}</p>}
              <div>
                <button
                  class="btn primary"
                  disabled={pending.value || recovery.value}
                  type="submit"
                >
                  {pending.value ? '儲存中…' : '儲存'}
                </button>{' '}
                <button
                  class="btn"
                  type="button"
                  disabled={pending.value}
                  onClick={() => guard(clearDraft)}
                >
                  取消
                </button>{' '}
                <button
                  class="btn"
                  type="button"
                  onClick={() => {
                    const a = document.createElement('a'),
                      u = URL.createObjectURL(
                        new Blob(
                          [
                            JSON.stringify({
                              kind: 'editor-draft',
                              version: 1,
                              programId: p.id,
                              ...editorState(),
                              draft: draft.peek()!,
                            } satisfies EditorDraft),
                          ],
                          { type: 'application/json' },
                        ),
                      );
                    a.href = u;
                    a.download = 'planner-draft.json';
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(u), 1000);
                  }}
                >
                  下載草稿
                </button>
              </div>
            </form>
          )}
        </>
      ) : plannerView.value === 'compare' ? (
        <>
          <fieldset>
            <legend>選擇二至三個觀察校系</legend>
            {programs.map((p) => (
              <label class="prep-choice">
                <input
                  type="checkbox"
                  disabled={pending.value || recovery.value}
                  checked={compare.some((x) => x.id === p.id)}
                  onChange={(e) => {
                    const checked = e.currentTarget.checked,
                      ids = compare.map((x) => x.id);
                    if (checked && ids.length >= 3) {
                      showToast('最多比較三校', 'error');
                      return;
                    }
                    void save((v) => {
                      v.compareSelection = checked
                        ? [...ids, p.id]
                        : ids.filter((id) => id !== p.id);
                      v.compareInitialized = true;
                    });
                  }}
                />
                {p.school} {p.deptDisplay} {p.deptDisplay.includes(p.plan)?'':p.plan}
              </label>
            ))}
          </fieldset>
          {compare.length < 2 && <p>請選擇至少兩個觀察校系。</p>}
          {[
            '報名',
            '考試',
            '必繳資料',
            '自傳／動機',
            '作品集',
            '推薦函',
            '招生對象',
            '名額',
            '費用',
            '來源',
          ].map((field) => (
            <section class="prep-compare">
              <h3>{field}</h3>
              {compare.map((p) => {
                const r = requirements.value?.programs[applicationKey(p.id)],
                  k =
                    field === '自傳／動機'
                      ? 'autobiography'
                      : field === '作品集'
                        ? 'portfolio'
                        : 'recommendation',
                  f = r?.fields[k];
                return (
                  <article>
                    <strong>
                      {p.school} {p.deptDisplay} {p.deptDisplay.includes(p.plan)?'':p.plan}
                    </strong>
                    <div>
                      {field === '報名' ? (
                        formatDateValue(p.phases.register)
                      ) : field === '考試' ? (
                        formatDateValue(p.phases.exam)
                      ) : field === '名額' ? (
                        p.quotaText
                      ) : field === '招生對象' ? (
                        p.target
                      ) : field === '費用' ? (
                        <Fee value={feeMap.get(p.id)} />
                      ) : field === '必繳資料' ? (
                        r ? (
                          <>
                            {r.coverage === 'partial' && <p>部分要求已核對</p>}
                            {r.requirements
                              .filter((r) => r.applicability === 'required')
                              .map((r) => (
                                <p>
                                  {r.title} · {reviewLabels[r.review]}
                                </p>
                              ))}
                          </>
                        ) : (
                          '要求待核對'
                        )
                      ) : field === '來源' ? (
                        p.links.map((l) => (
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {l.label}
                          </a>
                        ))
                      ) : f ? (
                        <>
                          <p>
                            {f.value ?? '待核對'} · {reviewLabels[f.review]}
                          </p>
                          <Sources sources={f.sources} />
                        </>
                      ) : (
                        '待核對'
                      )}
                    </div>
                    <button
                      class="btn"
                      id={`compare-${field}-${p.id}`}
                      onClick={() => open(p.id, '', `compare-${field}-${p.id}`)}
                    >
                      管理資料
                    </button>
                  </article>
                );
              })}
            </section>
          ))}
        </>
      ) : (
        <>
          {!programs.length && <p>先搜尋校系並加入觀察清單。</p>}
          <div class="prep-schools">
            {programs.map((p) => (
              <button
                class="btn"
                id={`school-${p.id}`}
                onClick={() => open(p.id, '', `school-${p.id}`)}
              >
                {p.school} {p.deptDisplay} {p.deptDisplay.includes(p.plan)?'':p.plan}
              </button>
            ))}
          </div>
          {['期限已過', '今天與未來七天', '之後', '期限待確認', '已備妥'].map(
            (label, group) => (
              <TaskGroup label={label} completed={group===4}>
                {taskRows(
                  preparation.value,
                  programs.map((p) => p.id),
                  now.value,
                  requirements.value,
                )
                  .filter((t) => t.group === group)
                  .map((t) => {
                    const p = programs.find((p) => p.id === t.programId)!;
                    return (
                      <article class="prep-row">
                        <strong>{t.item.title}</strong>
                        <span>
                          {p.school} {p.deptDisplay} {p.deptDisplay.includes(p.plan)?'':p.plan}
                        </span>
                        <span>
                          {t.effectiveDeadline
                            ? `${t.deadlineKind === 'official' ? '官方截止' : '個人預定'} ${t.effectiveDeadline}${t.deadlineKind==='official'&&t.officialDeadline?.time?` ${t.officialDeadline.time}`:''}`
                            : '期限待確認'}
                          {t.officialDeadline?.tentative ? '（暫定）' : ''}
                        </span>
                        {t.officialDeadline && t.item.plannedDate && (
                          <span>
                            官方 {t.officialDeadline.date}／個人{' '}
                            {t.item.plannedDate}
                          </span>
                        )}
                        {t.officialDeadline&&t.item.plannedDate>t.officialDeadline.date&&<span role="note">個人預定日晚於官方截止</span>}
                        <span>
                          {t.changed ? '要求已更新' : labels[t.item.status]}
                        </span>
                        <button
                          class="btn"
                          id={`task-${t.programId}-${t.item.id}`}
                          onClick={() =>
                            open(
                              t.programId,
                              t.item.id,
                              `task-${t.programId}-${t.item.id}`,
                            )
                          }
                        >
                          開啟
                        </button>
                      </article>
                    );
                  })}
              </TaskGroup>
            ),
          )}
          {Object.keys(preparation.value.materials).length > 0 && <section>
            <h3>共用資料整理</h3>
            {Object.values(preparation.value.materials).map((m) => {
              const refs = Object.values(preparation.value.applications)
                .flatMap((x) => Object.values(x))
                .filter((i) => i.materialId === m.id).length;
              return (
                <div class="prep-row">
                  <strong>{m.title}</strong>
                  <span>{refs} 項引用</span>
                  <button
                    class="btn"
                    disabled={pending.value || recovery.value}
                    onClick={() => {
                      if (
                        confirm(
                          refs
                            ? `解除 ${refs} 項引用並刪除共用資料？各校進度與備註會保留。`
                            : '刪除未引用資料？',
                        )
                      )
                        void save((v) => {
                          for (const items of Object.values(v.applications))
                            for (const i of Object.values(items))
                              if (i.materialId === m.id) i.materialId = null;
                          delete v.materials[m.id];
                        });
                    }}
                  >
                    刪除共用資料
                  </button>
                </div>
              );
            })}
          </section>}
          {!!legacyUnresolved.value.length && (
            <section>
              <h3>待對應的舊校系</h3>
              {legacyUnresolved.value.map((u) => (
                <p>
                  {preparation.value.programSnapshots?.[
                    applicationKey(u.programId)
                  ]?.school ?? u.programId}{' '}
                  {preparation.value.programSnapshots?.[
                    applicationKey(u.programId)
                  ]?.deptDisplay ?? ''}{' '}
                  · {u.portfolio.length} 個連結 · 進度 {u.todo ?? 0}
                </p>
              ))}
              <p>這些紀錄已保留在私人備份。</p>
            </section>
          )}
        </>
      )}
    </Modal>
  );
}
