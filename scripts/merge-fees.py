"""把代理查到的各校報名費（JSON 陣列）整理成 public/data/fees.json。

用法：python3 scripts/merge-fees.py <查證結果.json> [<更多.json> ...]

- 優待原文換算成「應繳比例」（0 = 免繳、0.4 = 減免 60%）；換算不了或簡章矛盾的留空，前端會以一般規定估算並標「估」。
- 依使用者要求，不採用推論值：簡章沒寫明的計畫別費用一律刪除。
- 多系規則（限報幾系、第二系起價格、優待限幾系）依各校 note 人工整理在 RULES。
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/data/fees.json'

# 每校多系規則：maxDepts 限報系數、additionalFee 第二系起每系費用、discountLimit 優待限幾系
RULES = {
    '國立臺灣大學': {'maxDepts': 1},
    '國立成功大學': {'maxDepts': 1},
    '國立中央大學': {'maxDepts': 1},
    '國立臺灣藝術大學': {'maxDepts': 1},
    '國立嘉義大學': {'maxDepts': 1},
    '國立臺北藝術大學': {'maxDepts': 1},
    '國立臺南藝術大學': {'maxDepts': 1},
    '輔仁大學': {'maxDepts': 1},
    '中山醫學大學': {'maxDepts': 1},
    '大同大學': {'maxDepts': 1},
    '玄奘大學': {'maxDepts': 1},
    '銘傳大學(臺北)': {'maxDepts': 1},
    '國立金門大學': {'maxDepts': 2},
    '淡江大學': {'maxDepts': 3},
    '國立暨南國際大學': {'maxDepts': 3, 'additionalFee': 400},
    '義守大學': {'additionalFee': 600},
    '國立臺灣海洋大學': {'discountLimit': 1},
    '國立中興大學': {'discountLimit': 1},
    '國立中山大學': {'discountLimit': 1},
    '國立高雄師範大學': {'discountLimit': 1},
    '國立屏東大學': {'discountLimit': 1},
    '逢甲大學': {'discountLimit': 1},
    '中原大學': {'discountLimit': 1},
    '東吳大學': {'discountLimit': 1},
}

# 簡章寫的是推論、不採用的欄位
DROP_PLAN_FEES = {'國立宜蘭大學', '國立臺南大學'}

# 簡章本身矛盾或寫法無法換算的，留空（前端估算）
AMBIGUOUS = {('國立東華大學', 'midLow')}

FREE = re.compile(r'免繳|全免|全額減免|減免全額|全數退還|全額退還|退全額|免收|全額優待|退還全額|\(免\)')
SIXTY = re.compile(r'減免\D{0,4}60|減免\s*百分之六十|十分之六|優待\D{0,4}60|退費\s*60|僅收\s*40')


def rate(text, fee):
    """把優待原文換算成應繳比例；換算不了回傳 None。"""
    if not text:
        return None
    if FREE.search(text):
        return 0.0
    if SIXTY.search(text):
        return 0.4
    m = re.search(r'退還\s*(\d+)\s*元', text)
    if m and fee:
        return round((fee - int(m.group(1))) / fee, 4)
    m = re.search(r'(?:繳|收)?\s*(\d+)\s*元', text)
    if m and fee:
        return round(int(m.group(1)) / fee, 4)
    return None


def prev_fee(note):
    note = note or ''
    m = re.search(r'(?:報名費|繳費金額)[^0-9免]*([0-9,]+)\s*元', note)
    if m:
        # 取金額前最後一次提到的學年度
        years = re.findall(r'(1\d\d)\s*學年度', note[: m.start()])
        if years:
            return int(m.group(1).replace(',', '')), int(years[-1])
    if re.search(r'115\s*學年度[^。]*免收', note or ''):
        return 0, 115
    return None, None


def main(paths):
    schools = {}
    for p in paths:
        for s in json.load(open(p, encoding='utf-8')):
            schools[s['school']] = s

    out = {}
    unparsed = []
    for name, s in sorted(schools.items()):
        fee = s.get('fee')
        entry = {
            'school': name,
            'status': s['status'],
            'fee': fee,
            'stage2Fee': s.get('stage2Fee'),
        }
        plan_fees = {} if name in DROP_PLAN_FEES else (s.get('planFees') or {})
        if plan_fees:
            entry['planFees'] = plan_fees
        if s.get('deptFees'):
            entry['deptFees'] = s['deptFees']
        for key, field in (('low', 'lowIncome'), ('midLow', 'midLowIncome')):
            text = s.get(field)
            if text:
                entry[field] = text
            if s['status'] == 'found':
                r = None if (name, key) in AMBIGUOUS else rate(text, fee)
                if r is None:
                    unparsed.append((name, field, text))
                else:
                    entry[key + 'Rate'] = r
        entry.update(RULES.get(name, {}))
        if s['status'] != 'found':
            pf, py = prev_fee(s.get('note'))
            if pf is not None:
                entry['prevFee'], entry['prevYear'] = pf, py
        for k in ('source', 'quote', 'note'):
            if s.get(k):
                entry[k] = s[k]
        entry['checkedAt'] = '2026-10-05'
        out[name] = entry

    OUT.write_text(json.dumps({'updatedAt': '2026-10-05', 'schools': out}, ensure_ascii=False, indent=1) + '\n')
    found = sum(1 for e in out.values() if e['status'] == 'found')
    print(f'{len(out)} 校，已查到 {found}，未公告 {len(out) - found}')
    for u in unparsed:
        print('  未換算（前端估算）：', *u)


if __name__ == '__main__':
    main(sys.argv[1:])
