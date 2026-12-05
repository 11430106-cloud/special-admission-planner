import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useId } from 'preact/hooks';
import { Icon } from './Icon';

/** 以原生 <dialog> 實作：焦點鎖定、Esc 關閉都由瀏覽器處理 */
export function Modal({
  title,
  onClose,
  onShown,
  children,
  variant = 'center',
  wide = false,
}: {
  title: ComponentChildren;
  onClose: () => void;
  onShown?: () => void;
  children: ComponentChildren;
  variant?: 'center' | 'drawer';
  wide?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) {
      d.showModal();
      onShown?.();
    }
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      class={`modal modal-${variant}${wide ? ' wide' : ''}`}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div class="modal-box">
        <header class="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            class="icon-btn"
            onClick={onClose}
            aria-label="關閉"
          >
            <Icon name="close" />
          </button>
        </header>
        <div class="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
