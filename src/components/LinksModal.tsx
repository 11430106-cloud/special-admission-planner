import { byId, linksId } from '../state/store';
import type { Link, LinkCategory } from '../types';
import { LINK_CATEGORY_LABEL } from '../types';
import { Icon } from './Icon';
import { Modal } from './Modal';

const ORDER: LinkCategory[] = ['brochure', 'register', 'admission', 'dept', 'other'];
const MOE_URL = 'https://srecruit.moe.edu.tw/';

const host = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return u;
  }
};

export function LinkList({ links }: { links: Link[] }) {
  const groups = ORDER.map((c) => ({ c, items: links.filter((l) => l.category === c) })).filter((g) => g.items.length);
  return (
    <div class="link-groups">
      {groups.map(({ c, items }) => (
        <section key={c} class="link-group" aria-label={LINK_CATEGORY_LABEL[c]}>
          {items.length > 1 && <h3>{LINK_CATEGORY_LABEL[c]}</h3>}
          {items.map((l) => (
            <a key={l.url} class={`link-card cat-${c}`} href={l.url} target="_blank" rel="noopener noreferrer">
              <span class="link-label">{items.length === 1 && c !== 'other' ? LINK_CATEGORY_LABEL[c] : l.label}</span>
              {items.length > 1 && (
                <span class="link-host">
                  {host(l.url)}
                  {l.source === 'moe' && <span class="src-tag">教育部</span>}
                </span>
              )}
              <Icon name="external" size={16} />
            </a>
          ))}
        </section>
      ))}
      <section class="link-group" aria-label="教育部招生資訊">
        <a class="link-card cat-other" href={MOE_URL} target="_blank" rel="noopener noreferrer">
          <span class="link-label">教育部招生資訊</span>
          <Icon name="external" size={16} />
        </a>
      </section>
    </div>
  );
}

export function LinksModal() {
  const p = linksId.value ? byId.value.get(linksId.value) : null;
  if (!p) return null;
  return (
    <Modal
      title={
        <>
          {p.deptDisplay}
          <small>{p.school}</small>
        </>
      }
      onClose={() => (linksId.value = null)}
    >
      <LinkList links={p.links} />
    </Modal>
  );
}
