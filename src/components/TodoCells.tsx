import {openPlanner,plannerFocus} from '../preparation/route';
import {validUrl} from '../preparation/model';
import {perform} from '../state/store';
import { useSignal } from '@preact/signals';
import { createPortal } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { canMoveTo, decodeTodo, encodeTodo, normalizeUrl, TODO_MAX, TODO_ORDER, TODO_PASSED, todoView } from '../lib/todo';
import {
  abbrs,
  byId,
  portfolio,
  portfolioId,
  PORTFOLIO_MAX,
  dropFromWatch,
  setPortfolio,
  setTodoStep,
  showToast,
  today,
  todo,
} from '../state/store';
import type { Program } from '../types';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** 貼在按鈕下方的選單（portal 到 body，避免被表格的 sticky 欄蓋住） */
function usePopover(rows: number) {
  const pos = useSignal<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos.value) return;
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      const t = e.target as Node;
      if (e.type === 'pointerdown' && (menu.current?.contains(t) || btn.current?.contains(t))) return;
      pos.value = null;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos.value]);

  const toggle = () => {
    if (pos.value) return (pos.value = null);
    const r = btn.current!.getBoundingClientRect();
    const h = 36 * rows + 8;
    const top = r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    pos.value = { top, left: Math.min(r.left, window.innerWidth - 228) };
  };
  return { pos, btn, menu, toggle, close: () => (pos.value = null) };
}

/** 待辦格的文字與樣式，核對畫面的預覽也用 */
export function todoDisplay(p: Program, raw: number, day: string) {
  const { step } = decodeTodo(raw);
  const view = todoView(p, raw, day);
  const passed = view.mode === 'result' && step === TODO_PASSED;
  const filled = view.mode === 'steps' ? Math.min(step, TODO_MAX) : TODO_MAX;
  return {
    view,
    step,
    filled,
    label: passed ? view.passed! : view.label,
    short: passed ? '通過' : view.short,
    cls: ['todo-btn', `step-${filled}`, view.urgent && 'urgent', view.mode === 'waiting' && 'waiting', view.mode === 'result' && 'result', passed && 'passed']
      .filter(Boolean)
      .join(' '),
  };
}

export function TodoText({ label, short, bars }: { label: string; short?: string; bars: number | null }) {
  return (
    <>
      <span class="todo-label">{label}</span>
      {short && <span class="todo-short">{short}</span>}
      {bars !== null && (
        <span class="todo-bars" aria-hidden="true">
          {TODO_ORDER.map((_, i) => (
            <i key={i} class={i < bars ? 'on' : ''} />
          ))}
        </span>
      )}
    </>
  );
}

/**
 * 待辦狀態
 * - 報名截止前：照順序點選，往回可跳多格，往前每次只能一格，選完即關閉
 * - 報名截止後：四格自動完成，顯示「月/日複試名單」
 * - 複試名單公布後：綠色顯示，可選通過或從觀察清單刪除
 */
export function TodoCell({ id, name }: { id: string; name: string }) {
  const p = byId.value.get(id)!;
  const raw = todo.value[id] ?? 0;
  const { view, step, filled, label, short, cls } = todoDisplay(p, raw, today.value);
  const save = (to: number) => {void perform(()=>setTodoStep(id, encodeTodo(to, view.early)));};
  const items: { label: string; checked: boolean; disabled: boolean; run: () => void }[] =
    view.mode === 'result'
      ? [
          { label: '通過', checked: step === TODO_PASSED, disabled: step === TODO_PASSED, run: () => save(TODO_PASSED) },
          {
            label: '刪除',
            checked: false,
            disabled: false,
            run: () => {
              void perform(()=>dropFromWatch(id));
              showToast(`已將 ${abbrs.value.get(id) ?? name} 移出觀察清單`, 'ok');
            },
          },
        ]
      : ['未開始', ...view.steps].map((label, to) => ({
          label,
          checked: to === Math.min(step, TODO_MAX),
          disabled: !canMoveTo(Math.min(step, TODO_MAX), to, view.max),
          run: () => save(to),
        }));

  const { pos, btn, menu, toggle } = usePopover(items.length);

  if (view.mode === 'waiting') {
    return (
      <span class="c-todo">
        <span class={cls} aria-label={`${name} 待辦：${label}`} title={label}>
          <TodoText label={label} short={short} bars={filled} />
        </span>
      </span>
    );
  }

  return (
    <span class="c-todo">
      <button
        ref={btn as preact.RefObject<HTMLButtonElement>}
        type="button"
        class={cls}
        aria-haspopup="menu"
        aria-expanded={!!pos.value}
        aria-label={`${name} 待辦：${label}`}
        title={label}
        onClick={toggle}
      >
        <TodoText label={label} short={short} bars={view.mode === 'steps' ? filled : null} />
      </button>
      {pos.value &&
        createPortal(
          <div ref={menu} class="menu todo-menu" role="menu" style={{ top: `${pos.value.top}px`, left: `${pos.value.left}px` }}>
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitemradio"
                aria-checked={it.checked}
                class="menu-item"
                disabled={it.disabled}
                onClick={() => {
                  it.run();
                  pos.value = null;
                }}
              >
                {it.label}
                {it.checked && (
                  <span class="check">
                    <Icon name="check" size={16} />
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </span>
  );
}

const linkLabel = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
};

/** 備審連結：一個時直接開啟，多個時列出選單；旁邊的按鈕修改 */
export function PortfolioCell({ id, name }: { id: string; name: string }) {
  const urls = (portfolio.value[id] ?? []).filter(validUrl);
  const { pos, btn, menu, toggle, close } = usePopover(urls.length);
  if (!urls.length)
    return (
      <span class="c-port">
        <button type="button" class="port-add" id={`portfolio-${id}`} onClick={() => (plannerFocus.value=`portfolio-${id}`,openPlanner(id))} aria-label={`新增 ${name} 備審連結`} title="新增備審連結">
          <Icon name="plus" size={16} />
        </button>
      </span>
    );
  return (
    <span class="c-port">
      {urls.length === 1 ? (
        <a class="port-open" href={urls[0]} target="_blank" rel="noopener noreferrer" title={urls[0]} aria-label={`開啟 ${name} 備審連結`}>
          <Icon name="external" size={16} />
        </a>
      ) : (
        <button
          ref={btn as preact.RefObject<HTMLButtonElement>}
          type="button"
          class="port-open port-many"
          aria-haspopup="menu"
          aria-expanded={!!pos.value}
          aria-label={`${name} 備審連結 ${urls.length} 個`}
          onClick={toggle}
        >
          <Icon name="external" size={16} />
          <span class="port-count">{urls.length}</span>
        </button>
      )}
      <button type="button" class="port-edit" id={`portfolio-${id}`} onClick={() => (plannerFocus.value=`portfolio-${id}`,openPlanner(id))} aria-label={`修改 ${name} 備審連結`} title="修改">
        <Icon name="pencil" size={14} />
      </button>
      {pos.value &&
        createPortal(
          <div ref={menu} class="menu todo-menu port-menu" role="menu" style={{ top: `${pos.value.top}px`, left: `${pos.value.left}px` }}>
            {urls.map((u) => (
              <a key={u} role="menuitem" class="menu-item" href={u} target="_blank" rel="noopener noreferrer" title={u} onClick={close}>
                <span class="port-menu-text">{linkLabel(u)}</span>
              </a>
            ))}
          </div>,
          document.body,
        )}
    </span>
  );
}

export function PortfolioModal() {
  const id = portfolioId.value;
  const rows = useSignal<string[]>(['']);
  const errors = useSignal<boolean[]>([]);
  useEffect(() => {
    const saved = id ? (portfolio.value[id] ?? []) : [];
    rows.value = saved.length ? [...saved] : [''];
    errors.value = [];
  }, [id]);
  if (!id) return null;
  const p = byId.value.get(id);
  const close = () => (portfolioId.value = null);
  const setRow = (i: number, v: string) => {
    rows.value = rows.value.map((r, j) => (j === i ? v : r));
    errors.value = errors.value.map((e, j) => (j === i ? false : e));
  };
  const save = () => {
    const parsed = rows.value.map((r) => (r.trim() ? normalizeUrl(r) : ''));
    const bad = parsed.map((u, i) => u === null && !!rows.value[i].trim());
    if (bad.some(Boolean)) return (errors.value = bad);
    setPortfolio(id, [...new Set(parsed.filter((u): u is string => !!u))]);
    close();
  };
  const paste = async (i: number) => {
    try {
      setRow(i, (await navigator.clipboard.readText()).trim());
    } catch {
      showToast('無法讀取剪貼簿，請手動貼上', 'error');
    }
  };
  return (
    <Modal title={`備審連結・${abbrs.value.get(id) ?? p?.deptDisplay ?? ''}`} onClose={close}>
      <form
        class="port-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {rows.value.map((r, i) => (
          <div key={i} class="port-row">
            <div class="copy-row">
              <input
                type="text"
                inputMode="url"
                placeholder="https://"
                value={r}
                aria-invalid={!!errors.value[i]}
                aria-label={`備審連結 ${i + 1}`}
                onInput={(e) => setRow(i, (e.target as HTMLInputElement).value)}
                autoFocus={i === rows.value.length - 1}
              />
              <button type="button" class="btn" onClick={() => paste(i)}>
                貼上
              </button>
              <button
                type="button"
                class="icon-btn"
                aria-label={`刪除連結 ${i + 1}`}
                title="刪除"
                onClick={() => {
                  rows.value = rows.value.length > 1 ? rows.value.filter((_, j) => j !== i) : [''];
                  errors.value = errors.value.filter((_, j) => j !== i);
                }}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            {errors.value[i] && <p class="port-error">網址格式不正確</p>}
          </div>
        ))}
        <div class="port-actions">
          {rows.value.length < PORTFOLIO_MAX && (
            <button type="button" class="btn port-more" onClick={() => (rows.value = [...rows.value, ''])}>
              <Icon name="plus" size={16} />
              新增連結
            </button>
          )}
          <button type="submit" class="btn primary">
            儲存
          </button>
        </div>
      </form>
    </Modal>
  );
}
