import { computeFees, formatNtd, sumFees, type Identity } from '../lib/fees';
import type { Program } from '../types';
import { abbrs, detailId, feeOverrides, fees, identity, modal, setFeeOverride, watched } from '../state/store';
import { Icon } from './Icon';
import { Modal } from './Modal';

const IDENTITIES: { id: Identity; label: string }[] = [
  { id: 'general', label: '一般' },
  { id: 'midLow', label: '中低收入戶' },
  { id: 'low', label: '低收入戶' },
];

const STATUS_TEXT = { not_published: '未公告', not_found: '查無', missing: '查無' } as const;

export function FeeCalculator() {
  // 同校的系排在一起（依加入順序），第二系起的價格與限報系數才看得清楚
  const order = new Map<string, number>();
  watched.value.forEach((p) => order.has(p.school) || order.set(p.school, order.size));
  const list: Program[] = [...watched.value].sort((a, b) => order.get(a.school)! - order.get(b.school)!);
  const ov = feeOverrides.value;
  const computed = computeFees(list, fees.value, identity.value, ov);
  const rows = list.map((p, i) => ({ p, f: computed[i] }));
  const total = sumFees(rows.map((r) => r.f));
  const hasStage2 = total.withStage2 !== total.stage1;

  return (
    <Modal title="報名費計算" onClose={() => (modal.value = null)} wide>
      <div class="fees">
        <div class="seg" role="group" aria-label="身分">
          {IDENTITIES.map((i) => (
            <button key={i.id} type="button" aria-pressed={identity.value === i.id} onClick={() => (identity.value = i.id)}>
              {i.label}
            </button>
          ))}
        </div>

        <div class="fee-total">
          <div>
            <span class="muted small">報名費合計</span>
            <strong>{formatNtd(total.stage1)}</strong>
          </div>
          {hasStage2 && (
            <div>
              <span class="muted small">含第二階段</span>
              <strong>{formatNtd(total.withStage2)}</strong>
            </div>
          )}
          <div>
            <span class="muted small">系所</span>
            <strong>
              {total.known}
              {total.unknown > 0 && <span class="fee-unknown"> ＋{total.unknown} 未知</span>}
              {total.over > 0 && <span class="fee-unknown"> ＋{total.over} 超過限報</span>}
            </strong>
          </div>
        </div>

        {list.length === 0 ? (
          <p class="muted">觀察清單是空的</p>
        ) : (
          <table class="fee-table">
            <thead>
              <tr>
                <th>系所</th>
                <th class="num">報名費</th>
                <th class="num">第二階段</th>
                <th aria-label="來源" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, f }) => (
                <tr key={p.id} class={f.overLimit ? 'over' : undefined}>
                  <td>
                    <button
                      type="button"
                      class="link-like plain"
                      onClick={() => {
                        modal.value = null;
                        detailId.value = p.id;
                      }}
                      title={`${p.school} ${p.deptDisplay}`}
                    >
                      {abbrs.value.get(p.id)}
                    </button>
                    {f.overLimit && <span class="warn-tag">限報 {f.maxDepts} 系</span>}
                  </td>
                  <td class="num">
                    {f.payable !== null && !f.overridden ? (
                      <span>
                        {formatNtd(f.payable)}
                        {f.estimated && <span class="est">估</span>}
                      </span>
                    ) : (
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={50}
                        class={`fee-input${f.overridden ? '' : ' empty'}`}
                        placeholder={
                          f.prev ? `${f.prev.year} 年 ${f.prev.fee}` : (STATUS_TEXT[f.status as keyof typeof STATUS_TEXT] ?? '自填')
                        }
                        value={f.overridden ? String(ov[p.id]) : ''}
                        aria-label={`${p.school} ${p.deptDisplay} 報名費`}
                        onInput={(e) => {
                          const v = (e.target as HTMLInputElement).value.trim();
                          setFeeOverride(p.id, v === '' ? null : Number(v));
                        }}
                      />
                    )}
                  </td>
                  <td class="num muted">{f.payableStage2 !== null ? formatNtd(f.payableStage2) : ''}</td>
                  <td class="fee-src">
                    {f.source && (
                      <a href={f.source} target="_blank" rel="noopener noreferrer" aria-label="簡章來源" title="簡章來源">
                        <Icon name="external" size={14} />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Modal>
  );
}
