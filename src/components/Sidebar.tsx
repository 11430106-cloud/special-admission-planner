import { useEffect, useRef } from 'preact/hooks';
import { filtersOpen, openFilters, openPage, page, sidebarOpen } from '../state/store';
import { FilterPanel } from './FilterPanel';
import { Icon } from './Icon';

const PAGES = [
  { id: 'schedule', name: '時程', icon: 'calendar' },
  { id: 'todos', name: '待辦清單', icon: 'todo' },
  { id: 'help', name: '使用說明', icon: 'help' },
] as const;

export function Sidebar({ onClose }: { onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const filterItem = useRef<HTMLButtonElement>(null);
  const inFilters = filtersOpen.value;
  const wasIn = useRef(inFilters);
  useEffect(() => {
    if (!sidebarOpen.value) return;
    if (wasIn.current !== inFilters) (inFilters ? back : filterItem).current?.focus();
    else if (window.matchMedia('(max-width: 1023px)').matches) (inFilters ? back : first).current?.focus();
    wasIn.current = inFilters;
  }, [sidebarOpen.value, inFilters]);
  return (
    <aside
      id="sidebar"
      class={`filters${sidebarOpen.value ? ' open' : ''}${inFilters ? '' : ' nav'}`}
      aria-label="側欄"
      aria-hidden={!sidebarOpen.value}
      inert={!sidebarOpen.value}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      {inFilters ? (
        <>
          <div class="filters-head">
            <button
              ref={back}
              type="button"
              class="icon-btn"
              onClick={() => (filtersOpen.value = false)}
              aria-label="返回選單"
              title="返回"
            >
              <Icon name="back" />
            </button>
            <h2>篩選學校</h2>
          </div>
          <FilterPanel />
        </>
      ) : (
        <nav>
          {PAGES.map(({ id, name, icon }, i) => (
            <>
              <button
                key={id}
                ref={i ? undefined : first}
                type="button"
                class="nav-item"
                aria-current={page.value === id ? 'page' : undefined}
                onClick={() => openPage(id)}
              >
                <Icon name={icon} />
                {name}
              </button>
              {id === 'schedule' && (
                <button ref={filterItem} type="button" class="nav-item" onClick={openFilters}>
                  <Icon name="filter" />
                  篩選學校
                </button>
              )}
            </>
          ))}
        </nav>
      )}
    </aside>
  );
}
