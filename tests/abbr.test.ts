import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildPrograms, parseSheetCsv } from '../scripts/build';
import { buildAbbrs, deptAbbr, programAbbr, schoolAbbr } from '../src/lib/abbr';

describe('校系簡稱', () => {
  it.each([
    [{ school: '國立臺灣師範大學', dept: '資訊工程學系', plan: '特殊選才' }, '師大資工'],
    [{ school: '國立臺灣大學', dept: '資訊工程學系', plan: '資安外加' }, '臺大資安'],
    [{ school: '國立臺灣大學', dept: '大氣科學系', plan: '特殊選才' }, '臺大大氣科學'],
    [{ school: '國立屏東大學', dept: '中國語文學系', plan: '特殊選才' }, '屏大中文'],
    [{ school: '國立臺灣大學', dept: '物理學系', plan: '特殊選才' }, '臺大物理'],
    [{ school: '國立清華大學', dept: '化學系', plan: '特殊選才' }, '清大化學'],
    [{ school: '國立中興大學', dept: '物理學系光電物理組', plan: '特殊選才' }, '中興物理光電物理組'],
  ])('%o → %s', (p, expected) => {
    expect(programAbbr(p)).toBe(expected);
  });

  it('應用外國語文先於外國語文', () => {
    expect(deptAbbr('應用外國語文學系', '特殊選才')).toBe('應外');
  });

  it('未列入對照表的學校有合理退路', () => {
    expect(schoolAbbr('國立測試大學')).toBe('測試大');
    expect(schoolAbbr('測試大學(臺北)')).toBe('測試大北');
  });
});

describe('簡稱不重名', () => {
  const rows = parseSheetCsv(readFileSync(resolve(__dirname, 'fixtures/sheet.csv'), 'utf8'));
  const { programs } = buildPrograms(rows, null);
  const m = buildAbbrs(programs);
  const of = (school: string, dept: string, plan: string) =>
    m.get(programs.find((p) => p.school === school && p.dept === dept && p.plan === plan)!.id);

  it('全部唯一', () => {
    expect(new Set(m.values()).size).toBe(programs.length);
  });

  it('同校多個資安外加標出所屬系或學程', () => {
    expect(of('輔仁大學', '人工智慧與資訊安全學士學位學程', '資安外加')).toBe('輔大資安（AI 學程）');
    expect(of('輔仁大學', '資訊工程學系', '資安外加')).toBe('輔大資安（資工系）');
    expect(of('輔仁大學', '醫學資訊與創新應用學士學位學程', '資安外加')).toBe('輔大資安（醫創學程）');
    expect(of('國立中興大學', '資訊工程學系', '資安外加')).toBe('中興資安（資工系）');
    expect(of('國立中興大學', '應用數學系應用數學組', '資安外加')).toBe('中興資安（應數系應數組）');
    expect(of('國立中興大學', '應用數學系數據科學與計算組', '資安外加')).toBe('中興資安（應數系數據組）');
  });

  it('只有一個資安外加的學校維持簡短', () => {
    expect(of('國立臺灣大學', '資訊工程學系', '資安外加')).toBe('臺大資安');
  });

  it('同系不同計畫標出計畫', () => {
    expect(of('國立臺灣海洋大學', '資訊工程學系', '特殊選才')).toBe('海大資工');
    expect(of('國立臺灣海洋大學', '資訊工程學系', '願景計畫')).toBe('海大資工（願景）');
  });
});
