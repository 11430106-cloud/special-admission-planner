import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { openPlanner } from '../preparation/route';
import { checkTodo, listTodos, removeTodo, saveTodo, type Todo } from '../preparation/todos';
import { allRequirements } from '../preparation/upload';
import type { Profile } from '../state/profile';
import {
  abbrs,
  applyPlan,
  byId,
  committed,
  openFilters,
  perform,
  showToast,
  today,
  undoPlan,
  watched,
} from '../state/store';
import { Icon } from './Icon';
import { Modal } from './Modal';

const LABELS = { required: '', optional: '選繳', conditional: '依條件繳交', unknown: '待確認' };
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}`;
const context = () => ({
  programs: byId.peek(),
  requirements: allRequirements.peek(),
  now: new Date(),
  today: today.peek(),
});
const apply = (build: (p: Profile) => Profile) =>
  perform(() => {
    applyPlan(build);
    return true;
  });
const schools = (t: Todo) => t.members.map((m) => abbrs.value.get(m.programId)).join('、');

function TodoRow({ todo: t, onEdit }: { todo: Todo; onEdit: () => void }) {
  const soon = !t.done && !t.locked && !!t.due && Date.parse(t.due) - Date.parse(today.value) <= 3 * 864e5;
  const about = [
    LABELS[t.applicability],
    t.status === 'preparing' && '準備中',
    t.changed && '簡章要求已更新',
    t.official && `簡章${md(t.official)}截止`,
  ].filter(Boolean);
  const text = (
    <>
      <span class="todo-title">{t.title}</span>
      <span class="todo-schools">{schools(t)}</span>
      {about.length > 0 && <span class="todo-schools">{about.join('，')}</span>}
      {t.note && <span class="todo-note">{t.note}</span>}
    </>
  );
  return (
    <li>
      <input
        type="checkbox"
        aria-label={`${t.title} ${schools(t)}`}
        checked={t.done}
        disabled={t.locked}
        onChange={(e) => {
          const done = e.currentTarget.checked;
          void apply((p) => checkTodo(p, t, done, context()));
        }}
      />
      {t.step ? (
        <div class="todo-item">{text}</div>
      ) : (
        <button type="button" class="todo-item" onClick={onEdit}>
          {text}
        </button>
      )}
      <span class={`todo-due${soon ? ' soon' : ''}`}>
        {t.due && `${md(t.due)}${t.time && ` ${t.time}`}${t.locked ? ' 開始' : ''}${t.tentative ? '（暫定）' : ''}`}
      </span>
    </li>
  );
}

function TodoForm({ todo, onClose }: { todo: Todo | null; onClose: () => void }) {
  const title = useSignal(todo?.title ?? '');
  const due = useSignal(todo?.due ?? '');
  const note = useSignal(todo?.note ?? '');
  const chosen = useSignal(
    todo ? todo.members.map((m) => m.programId) : watched.peek().length === 1 ? [watched.peek()[0].id] : [],
  );
  const save = async () => {
    const input = { title: title.peek().trim(), due: due.peek(), note: note.peek().trim(), programs: chosen.peek() };
    if (await apply((p) => saveTodo(p, todo, input, context()))) onClose();
  };
  const remove = async () => {
    if (!(await apply((p) => removeTodo(p, todo!)))) return;
    onClose();
    showToast('已刪除', 'ok', 10_000, {
      label: '復原',
      run: () =>
        void perform(() => {
          if (undoPlan()) showToast('已復原', 'ok');
          else showToast('之後又改過內容，沒有復原', 'error');
        }),
    });
  };
  const official = todo?.members.filter((m) => m.item?.requirementId) ?? [];
  return (
    <Modal
      title={todo ? '編輯待辦' : '新增待辦'}
      onClose={onClose}
      footer={
        <>
          {todo && (
            <button type="button" class="btn danger" onClick={() => void remove()}>
              刪除
            </button>
          )}
          <button
            type="submit"
            form="todo-form"
            class="btn primary todo-save"
            disabled={!title.value.trim() || !chosen.value.length}
          >
            儲存
          </button>
        </>
      }
    >
      <form
        id="todo-form"
        class="prep-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          待辦事項
          <input
            required
            maxLength={120}
            value={title.value}
            onInput={(e) => (title.value = e.currentTarget.value)}
          />
        </label>
        <label>
          截止日
          <input type="date" value={due.value} onInput={(e) => (due.value = e.currentTarget.value)} />
        </label>
        <fieldset class="todo-programs">
          <legend>學校</legend>
          {watched.value.map((p) => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={chosen.value.includes(p.id)}
                onChange={(e) =>
                  (chosen.value = e.currentTarget.checked
                    ? [...chosen.peek(), p.id]
                    : chosen.peek().filter((id) => id !== p.id))
                }
              />
              {abbrs.value.get(p.id)}
            </label>
          ))}
        </fieldset>
        <label>
          備註
          <textarea maxLength={2000} value={note.value} onInput={(e) => (note.value = e.currentTarget.value)} />
        </label>
        {official.length > 0 && (
          <p class="todo-sources">
            {official.map((m) => (
              <button
                key={m.programId}
                type="button"
                class="link-like"
                onClick={() => {
                  onClose();
                  openPlanner(m.programId, m.item!.id);
                }}
              >
                {abbrs.value.get(m.programId)}簡章原文
              </button>
            ))}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function TodoPage() {
  const now = useSignal(new Date());
  const editing = useSignal<{ todo: Todo | null } | null>(null);
  useEffect(() => {
    const refresh = () => (now.value = new Date());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const todos = committed.value
    ? listTodos(committed.value, {
        programs: byId.value,
        requirements: allRequirements.value,
        now: now.value,
        today: today.value,
      })
    : [];
  const list = (rows: Todo[]) => (
    <ul class="todo-list">
      {rows.map((t) => (
        <TodoRow key={t.key} todo={t} onEdit={() => (editing.value = { todo: t })} />
      ))}
    </ul>
  );
  const done = todos.filter((t) => t.done);
  const closed = todos.filter((t) => t.closed);
  return (
    <section class="page">
      <div class="page-head">
        <h2>待辦清單</h2>
        {watched.value.length > 0 && (
          <button type="button" class="btn" onClick={() => (editing.value = { todo: null })}>
            <Icon name="plus" size={16} />
            新增
          </button>
        )}
      </div>
      {watched.value.length ? (
        list(todos.filter((t) => !t.done && !t.closed))
      ) : (
        <div class="page-empty">
          <p>加入校系後，要交的資料和截止日會列在這裡</p>
          <button type="button" class="btn primary" onClick={openFilters}>
            篩選學校
          </button>
        </div>
      )}
      {done.length > 0 && (
        <details>
          <summary>已完成 {done.length}</summary>
          {list(done)}
        </details>
      )}
      {closed.length > 0 && (
        <details>
          <summary>已截止 {closed.length}</summary>
          {list(closed)}
        </details>
      )}
      {editing.value && <TodoForm todo={editing.value.todo} onClose={() => (editing.value = null)} />}
    </section>
  );
}
