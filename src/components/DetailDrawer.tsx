import { templateUrl, toEvents } from '../calendar/events';
import { formatDateValue } from '../lib/parse';
import { feeFor, formatNtd } from '../lib/fees';
import { byId, detailId, feeOverrides, fees, identity, statuses, toggleWatch, watchSet } from '../state/store';
import { PHASE_LABEL, PHASES } from '../types';
import { Icon } from './Icon';
import { LinkList } from './LinksModal';
import { Modal } from './Modal';

const EVENT_LABEL: Record<string, string> = {
  announce: '簡章公告',
  register: '報名期間',
  deadline: '報名截止',
  exam: '考試',
  result: '放榜',
};

export function DetailDrawer() {
  const p = detailId.value ? byId.value.get(detailId.value) : null;
  if (!p) return null;
  // 考試日期已核對簡章時，不再列出試算表與教育部的差異
  const diffs = (p.moe?.diffs ?? []).filter((d) => !(d.phase === 'exam' && p.examSource));
  const listed = watchSet.value.has(p.id);
  const st = statuses.value.get(p.id);
  const events = toEvents(p);
  const f = feeFor(p, fees.value, identity.value, feeOverrides.value[p.id]);
  const feeText =
    f.payable === null
      ? f.status === 'not_published'
        ? `簡章未公告${f.prev ? `（${f.prev.year} 學年 ${formatNtd(f.prev.fee)}）` : ''}`
        : '查無'
      : `${formatNtd(f.payable)}${f.estimated ? '（估）' : ''}${f.payableStage2 ? `，第二階段 ${formatNtd(f.payableStage2)}` : ''}${f.maxDepts ? `，限報 ${f.maxDepts} 系` : ''}`;
  return (
    <Modal
      variant="drawer"
      title={
        <>
          {p.deptDisplay}
          <small>{p.school}</small>
        </>
      }
      onClose={() => (detailId.value = null)}
    >
      <div class="detail">
        <div class="detail-actions">
          <button type="button" class={`btn${listed ? '' : ' primary'}`} onClick={() => toggleWatch(p.id)}>
            <Icon name={listed ? 'bookmark-fill' : 'bookmark'} size={16} /> {listed ? '移出觀察清單' : '加入觀察清單'}
          </button>
          {st && <span class={`badge tone-${st.tone}`}>{st.label}</span>}
        </div>

        <dl class="kv">
          <dt>區域 / 立別</dt>
          <dd>
            {p.region}・{p.ownership}
          </dd>
          <dt>計畫類別</dt>
          <dd>{p.plan}</dd>
          <dt>學群</dt>
          <dd>{p.clusters.join('、')}</dd>
          <dt>招生名額</dt>
          <dd>{p.quotaText}</dd>
          <dt>報名費</dt>
          <dd>{feeText}</dd>
        </dl>

        <h3>時程</h3>
        <ul class="phase-list">
          {PHASES.flatMap((k) => [
            ...(k === 'exam' && p.stage1 && p.stage1 !== 'none'
              ? [
                  <li key="stage1">
                    <span class="phase-mk" />
                    <span class="phase-name">複試名單</span>
                    <span class="phase-date">{p.stage1.replace(/-/g, '/')}</span>
                  </li>,
                ]
              : []),
            ...(k === 'exam' && p.notice
              ? [
                  <li key="notice">
                    <span class="phase-mk" />
                    <span class="phase-name">面試公告</span>
                    <span class="phase-date">{p.notice.replace(/-/g, '/')}</span>
                  </li>,
                ]
              : []),
            <li key={k}>
              <span class="phase-mk">
                <i class={`mk mk-${k}${p.phases[k].kind === 'date' && (p.phases[k] as any).tentative ? ' tentative' : ''}`} />
              </span>
              <span class="phase-name">{PHASE_LABEL[k]}</span>
              <span class="phase-date">{formatDateValue(p.phases[k])}</span>
              {k === 'exam' && p.examSource && (
                <a class="phase-src" href={p.examSource.url} target="_blank" rel="noopener noreferrer" title={`${p.examSource.checkedAt} 核對`}>
                  簡章
                </a>
              )}
              {k === 'exam' && p.examSource?.note && <span class="muted small">{p.examSource.note}</span>}
              {p.suspect?.includes(k) && <span class="badge tone-urgent">疑似年份錯誤</span>}
            </li>,
          ])}
        </ul>
        {diffs.length > 0 && (
          <div class="notice">
            <strong>試算表與教育部網站日期不同：</strong>
            <ul>
              {diffs.map((d) => (
                <li key={d.phase}>
                  {PHASE_LABEL[d.phase]}：試算表「{d.sheet}」／教育部「{d.moe}」
                </li>
              ))}
            </ul>
            以各校簡章為準。
          </div>
        )}

        {events.length > 0 && (
          <>
            <h3>加到 Google 日曆（單筆）</h3>
            <div class="chip-row">
              {events.map((e) => (
                <a key={e.key} class="chip-link" href={templateUrl(e)} target="_blank" rel="noopener noreferrer">
                  <Icon name="calendar" size={14} /> {EVENT_LABEL[e.phase]}
                </a>
              ))}
            </div>
          </>
        )}

        <h3>連結</h3>
        <LinkList links={p.links} />

        {p.target && (
          <>
            <h3>招生對象</h3>
            <p class="pre">{p.target}</p>
          </>
        )}
        {p.examItems && (
          <>
            <h3>考試項目</h3>
            <p class="pre">{p.examItems}</p>
          </>
        )}
        {p.note && (
          <>
            <h3>備註</h3>
            <p class="pre">{p.note}</p>
          </>
        )}
        {p.moe?.contact && (
          <>
            <h3>聯絡資訊（教育部網站）</h3>
            <p class="pre">{p.moe.contact}</p>
          </>
        )}
      </div>
    </Modal>
  );
}
