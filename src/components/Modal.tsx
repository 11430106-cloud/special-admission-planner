import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useId } from 'preact/hooks';
import { Icon } from './Icon';

/** 以原生 <dialog> 實作：焦點鎖定、Esc 關閉都由瀏覽器處理 */
export function Modal({
  title,
  onClose,
  onShown,
  children,
  footer,
  variant = 'center',
  wide = false,
  backdropClose = true,
}: {
  title: ComponentChildren;
  onClose: () => void;
  onShown?: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  variant?: 'center' | 'drawer';
  wide?: boolean;
  backdropClose?: boolean;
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
  // 關閉後焦點回到打開它的按鈕
  useEffect(() => () => ref.current?.close(), []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      class={`modal modal-${variant}${wide ? ' wide' : ''}`}
      onClick={(e) => {
        if (backdropClose && e.target === ref.current) onClose();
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
        {footer && <footer class="modal-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
