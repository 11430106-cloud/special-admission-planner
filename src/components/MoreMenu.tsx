import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { modal, theme } from '../state/store';
import { Icon } from './Icon';
import { THEMES } from './ThemeMenu';

/** 手機頂列空間不夠，把報名費、行事曆、主題、設定收在這裡 */
export function MoreMenu() {
  const open = useSignal(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open.value) return;
    const onDoc = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) open.value = false;
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open.value]);

  const go = (m: 'fees' | 'calendar' | 'settings') => {
    open.value = false;
    modal.value = m;
  };

  return (
    <div class="theme-menu phone-only" ref={ref} onKeyDown={(e) => e.key === 'Escape' && (open.value = false)}>
      <button
        type="button"
        class="icon-btn"
        aria-haspopup="menu"
        aria-expanded={open.value}
        aria-label="更多"
        onClick={() => (open.value = !open.value)}
      >
        <Icon name="more" />
      </button>
      {open.value && (
        <div class="menu" role="menu" aria-label="更多">
          <button type="button" role="menuitem" class="menu-item" onClick={() => go('fees')}>
            <Icon name="calculator" size={18} />
            報名費計算
          </button>
          <button type="button" role="menuitem" class="menu-item" onClick={() => go('calendar')}>
            <Icon name="calendar" size={18} />
            同步行事曆
          </button>
          <button type="button" role="menuitem" class="menu-item" onClick={() => go('settings')}>
            <Icon name="gear" size={18} />
            設定
          </button>
          <div class="menu-sep" role="separator" />
          {THEMES.map((t) => (
            <button
              key={t.id}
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
              {theme.value === t.id && (
                <span class="check">
                  <Icon name="check" size={16} />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
