import type { Signal } from '@preact/signals';
import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

/** 打多少長多高的輸入框，Enter 送出 */
export function GrowingInput({
  text,
  hint,
  placeholder = hint,
  readOnly,
  maxLength,
  onSend,
  inputRef,
}: {
  text: Signal<string>;
  hint: string;
  placeholder?: string;
  readOnly: boolean;
  maxLength: number;
  onSend: () => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? own;
  useLayoutEffect(() => {
    const box = ref.current!;
    box.style.height = '';
    // 外框上下各 1px
    if (box.scrollHeight > box.clientHeight) box.style.height = `${box.scrollHeight + 2}px`;
  }, [text.value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      maxLength={maxLength}
      enterkeyhint="send"
      placeholder={placeholder}
      aria-label={hint}
      value={text.value}
      readOnly={readOnly}
      onInput={(e) => (text.value = e.currentTarget.value)}
      onKeyDown={(e) => {
        // 注音選字時的 Enter 不算送出，Safari 只看得出 229
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        onSend();
      }}
    />
  );
}
