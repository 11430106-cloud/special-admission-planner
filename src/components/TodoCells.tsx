import { useSignal } from '@preact/signals';
import { createPortal } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { canMoveTo, decodeTodo, encodeTodo, normalizeUrl, TODO_MAX, TODO_ORDER, TODO_PASSED, todoView } from '../lib/todo';
import {
  abbrs,
  byId,
  portfolio,
  portfolioId,
  removeFromWatch,
  setPortfolio,
  setTodoStep,
  showToast,
  today,
  todo,
} from '../state/store';
import { Icon } from './Icon';
import { Modal } from './Modal';

/**
 * 待辦狀態
 * - 報名截止前：照順序點選，往回可跳多格，往前每次只能一格，選完即關閉
 * - 報名截止後：四格自動完成，顯示「月/日複試名單」
 * - 複試名單公布後：綠色顯示，可選通過或從觀察清單刪除
 */
export function TodoCell({ id, name }: { id: string; name: string }) {
  const p = byId.value.get(id)!;
  const raw = todo.value[id] ?? 0;
  const { step } = decodeTodo(raw);
  const view = todoView(p, raw, today.value);
  const save = (to: number) => setTodoStep(id, encodeTodo(to, view.early));
  const pos = useSignal<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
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

  const items: { label: string; checked: boolean; disabled: boolean; run: () => void }[] =
    view.mode === 'result'
      ? [
          { label: '通過', checked: step === TODO_PASSED, disabled: step === TODO_PASSED, run: () => save(TODO_PASSED) },
          {
            label: '刪除',
            checked: false,
            disabled: false,
            run: () => {
              removeFromWatch([id]);
              setTodoStep(id, 0);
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

  const toggle = () => {
    if (pos.value) return (pos.value = null);
    const r = btn.current!.getBoundingClientRect();
    const h = 36 * items.length + 8;
    const top = r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    pos.value = { top, left: Math.min(r.left, window.innerWidth - 168) };
  };

  const passed = view.mode === 'result' && step === TODO_PASSED;
  const label = passed ? view.passed! : view.label;
  const short = passed ? '通過' : view.short;
  const filled = view.mode === 'steps' ? Math.min(step, TODO_MAX) : TODO_MAX;
  const cls = ['todo-btn', `step-${filled}`, view.urgent && 'urgent', view.mode === 'waiting' && 'waiting', view.mode === 'result' && 'result', passed && 'passed']
    .filter(Boolean)
    .join(' ');

  if (view.mode === 'waiting') {
    return (
      <span class="c-todo">
        <span class={cls} aria-label={`${name} 待辦：${label}`} title={label}>
          <span class="todo-label">{label}</span>
          {short && <span class="todo-short">{short}</span>}
          <span class="todo-bars" aria-hidden="true">
            {TODO_ORDER.map((_, i) => (
              <i key={i} class="on" />
            ))}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span class="c-todo">
      <button
        ref={btn}
        type="button"
        class={cls}
        aria-haspopup="menu"
        aria-expanded={!!pos.value}
        aria-label={`${name} 待辦：${label}`}
        title={label}
        onClick={toggle}
      >
        <span class="todo-label">{label}</span>
        {short && <span class="todo-short">{short}</span>}
        {view.mode === 'steps' && (
          <span class="todo-bars" aria-hidden="true">
            {TODO_ORDER.map((_, i) => (
              <i key={i} class={i < filled ? 'on' : ''} />
            ))}
          </span>
        )}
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

/** 備審連結：有連結時可直接開啟，旁邊的按鈕修改 */
export function PortfolioCell({ id, name }: { id: string; name: string }) {
  const url = portfolio.value[id];
  return (
    <span class="c-port">
      {url ? (
        <>
          <a class="port-open" href={url} target="_blank" rel="noopener noreferrer" title={url} aria-label={`開啟 ${name} 備審連結`}>
            <Icon name="external" size={16} />
          </a>
          <button type="button" class="port-edit" onClick={() => (portfolioId.value = id)} aria-label={`修改 ${name} 備審連結`} title="修改">
            <Icon name="pencil" size={14} />
          </button>
        </>
      ) : (
        <button type="button" class="port-add" onClick={() => (portfolioId.value = id)} aria-label={`貼上 ${name} 備審連結`} title="貼上備審連結">
          <Icon name="plus" size={16} />
        </button>
      )}
    </span>
  );
}

export function PortfolioModal() {
  const id = portfolioId.value;
  const value = useSignal('');
  const error = useSignal(false);
  useEffect(() => {
    value.value = id ? (portfolio.value[id] ?? '') : '';
    error.value = false;
  }, [id]);
  if (!id) return null;
  const p = byId.value.get(id);
  const close = () => (portfolioId.value = null);
  const save = () => {
    const url = normalizeUrl(value.value);
    if (!url) return (error.value = true);
    setPortfolio(id, url);
    close();
  };
  const paste = async () => {
    try {
      value.value = (await navigator.clipboard.readText()).trim();
      error.value = false;
    } catch {
      showToast('無法讀取剪貼簿，請手動貼上', 'error');
    }
  };
  const existing = portfolio.value[id];
  return (
    <Modal title={`備審連結・${abbrs.value.get(id) ?? p?.deptDisplay ?? ''}`} onClose={close}>
      <form
        class="port-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div class="copy-row">
          <input
            type="text"
            inputMode="url"
            placeholder="https://"
            value={value.value}
            aria-invalid={error.value}
            aria-label="備審連結"
            onInput={(e) => {
              value.value = (e.target as HTMLInputElement).value;
              error.value = false;
            }}
            autoFocus
          />
          <button type="button" class="btn" onClick={paste}>
            貼上
          </button>
        </div>
        {error.value && <p class="port-error">網址格式不正確</p>}
        <div class="port-actions">
          {existing && (
            <a class="btn port-go" href={existing} target="_blank" rel="noopener noreferrer">
              開啟
            </a>
          )}
          {existing && (
            <button
              type="button"
              class="btn danger"
              onClick={() => {
                setPortfolio(id, null);
                close();
              }}
            >
              移除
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
