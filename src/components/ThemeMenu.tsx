import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { Theme } from '../state/persist';
import { theme } from '../state/store';
import { Icon } from './Icon';

export const THEMES: { id: Theme; name: string; swatch: string[] }[] = [
  { id: 'system', name: '跟隨系統', swatch: ['#ffffff', '#2557d6', '#111318'] },
  { id: 'light', name: '淺色', swatch: ['#ffffff', '#dce6fb', '#2557d6'] },
  { id: 'dark', name: '深色', swatch: ['#111318', '#23345a', '#7aa7ff'] },
  { id: 'tea', name: '特上紅茶', swatch: ['#fbf6ef', '#edd5bd', '#8e3f14'] },
  { id: 'lemon-tea', name: '特上檸檬紅茶', swatch: ['#fffcef', '#f7dc5c', '#8a4e0e'] },
];

export function ThemeMenu() {
  const open = useSignal(false);
  const ref = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open.value) return;
    const idx = THEMES.findIndex((t) => t.id === theme.value);
    items.current[idx]?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) open.value = false;
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open.value]);

  const onKey = (e: KeyboardEvent) => {
    const i = items.current.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') open.value = false;
    else if (e.key === 'ArrowDown') items.current[(i + 1) % THEMES.length]?.focus();
    else if (e.key === 'ArrowUp') items.current[(i - 1 + THEMES.length) % THEMES.length]?.focus();
    else return;
    e.preventDefault();
  };

  const cur = THEMES.find((t) => t.id === theme.value)!;
  return (
    <div class="theme-menu" ref={ref} onKeyDown={onKey}>
      <button
        type="button"
        class="btn"
        aria-haspopup="menu"
        aria-expanded={open.value}
        aria-label={`主題：${cur.name}`}
        onClick={() => (open.value = !open.value)}
      >
        <Icon name="palette" />
        <span class="hide-narrow">{cur.name}</span>
      </button>
      {open.value && (
        <div class="menu" role="menu" aria-label="選擇主題">
          {THEMES.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={theme.value === t.id}
              class="menu-item"
              onClick={() => {
                theme.value = t.id;
                open.value = false;
              }}
            >
              <span class="swatch" aria-hidden="true">
                {t.swatch.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              {t.name}
              {theme.value === t.id && <span class="check"><Icon name="check" size={16} /></span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
