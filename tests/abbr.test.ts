import { describe, expect, it } from 'vitest';
import { deptAbbr, programAbbr, schoolAbbr } from '../src/lib/abbr';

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
