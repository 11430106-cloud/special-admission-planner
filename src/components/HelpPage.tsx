import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { guide } from '../../supabase/functions/help/guide';
import type { HelpRequest, Turn } from '../../supabase/functions/help/prompt';
import { callFunction, functionsOn } from '../state/sync';
import { GrowingInput } from './GrowingInput';
import { Icon } from './Icon';

const question = signal('');
const turns = signal<Turn[]>([]);
const asking = signal('');
const error = signal('');

async function ask() {
  const q = question.peek().trim();
  if (!q || asking.peek()) return;
  asking.value = q;
  question.value = '';
  error.value = '';
  try {
    const body: HelpRequest = { question: q, turns: turns.peek().slice(-3) };
    const { answer } = await callFunction<{ answer: string }>('help', body, new AbortController().signal);
    turns.value = [...turns.peek(), { question: q, answer }];
  } catch (e) {
    error.value = (e as Error).message;
    question.value ||= q;
  } finally {
    asking.value = '';
  }
}

export function HelpInput() {
  const waiting = !!asking.value;
  return (
    <form
      class="voice-input"
      onSubmit={(e) => {
        e.preventDefault();
        void ask();
      }}
    >
      <GrowingInput text={question} hint="問這個網站怎麼用" readOnly={waiting} maxLength={500} onSend={() => void ask()} />
      <button type="submit" class="btn primary voice-btn" aria-label="送出" title="送出" aria-disabled={waiting || !question.value.trim()}>
        <Icon name="send" size={22} />
      </button>
    </form>
  );
}

export function HelpPage() {
  const last = useRef<HTMLDivElement>(null);
  const count = turns.value.length;
  useEffect(() => {
    if (asking.value || error.value || count) last.current?.scrollIntoView({ block: 'end' });
  }, [asking.value, error.value, count]);
  return (
    <section class="page guide">
      <div class="page-head">
        <h2>使用說明</h2>
      </div>
      {guide(functionsOn).map(({ title, steps, lines }) => (
        <section key={title}>
          <h3>{title}</h3>
          {steps.length > 0 && (
            <ol>
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          {lines.map((l) => <p key={l}>{l}</p>)}
        </section>
      ))}
      <p>
        <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener">
          隱私權說明
        </a>
      </p>
      <div ref={last} class="help-chat" aria-live="polite">
        {turns.value.map((t, i) => (
          <article key={i}>
            <strong>{t.question}</strong>
            <p>{t.answer}</p>
          </article>
        ))}
        {asking.value && (
          <article>
            <strong>{asking.value}</strong>
            <p class="muted">回答中</p>
          </article>
        )}
        {error.value && <p class="voice-problem">{error.value}</p>}
      </div>
    </section>
  );
}
