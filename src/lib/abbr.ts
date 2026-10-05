/** 濃縮模式用的校系簡稱，例：國立臺灣師範大學 資訊工程學系 → 師大資工 */

const SCHOOL: Record<string, string> = {
  世新大學: '世新',
  中原大學: '中原',
  中國文化大學: '文化',
  中山醫學大學: '中山醫',
  亞洲大學: '亞大',
  佛光大學: '佛光',
  元智大學: '元智',
  南華大學: '南華',
  國立中央大學: '中央',
  國立中山大學: '中山',
  國立中正大學: '中正',
  國立中興大學: '中興',
  國立嘉義大學: '嘉大',
  國立宜蘭大學: '宜大',
  國立屏東大學: '屏大',
  國立成功大學: '成大',
  國立政治大學: '政大',
  國立暨南國際大學: '暨大',
  國立東華大學: '東華',
  國立清華大學: '清大',
  國立聯合大學: '聯大',
  國立臺中教育大學: '中教大',
  國立臺北大學: '北大',
  國立臺北教育大學: '北教大',
  國立臺北藝術大學: '北藝大',
  國立臺南大學: '南大',
  國立臺南藝術大學: '南藝大',
  國立臺東大學: '東大',
  國立臺灣大學: '臺大',
  國立臺灣師範大學: '師大',
  國立臺灣海洋大學: '海大',
  國立臺灣藝術大學: '臺藝大',
  國立臺灣體育運動大學: '臺體大',
  國立金門大學: '金大',
  國立陽明交通大學: '陽明交大',
  國立體育大學: '國體大',
  國立高雄大學: '高大',
  國立高雄師範大學: '高師大',
  大同大學: '大同',
  大葉大學: '大葉',
  實踐大學: '實踐',
  '實踐大學(臺北)': '實踐北',
  '實踐大學(高雄)': '實踐高',
  慈濟大學: '慈濟',
  東吳大學: '東吳',
  東海大學: '東海',
  淡江大學: '淡江',
  玄奘大學: '玄奘',
  真理大學: '真理',
  '真理大學(臺北)': '真理北',
  義守大學: '義守',
  臺北市立大學: '北市大',
  臺北醫學大學: '北醫',
  輔仁大學: '輔大',
  逢甲大學: '逢甲',
  銘傳大學: '銘傳',
  '銘傳大學(桃園)': '銘傳桃',
  '銘傳大學(臺北)': '銘傳北',
  長庚大學: '長庚',
  長榮大學: '長榮',
  靜宜大學: '靜宜',
  馬偕醫學大學: '馬偕',
  高雄醫學大學: '高醫',
};

export function schoolAbbr(school: string): string {
  if (SCHOOL[school]) return SCHOOL[school];
  const m = /\((.+?)\)|（(.+?)）/.exec(school);
  const base = school.replace(/\(.*?\)|（.*?）/g, '').replace(/^國立/, '').replace(/大學$/, '大');
  return base + (m ? (m[1] ?? m[2]).slice(-1) : '');
}

/** 會由長到短套用，避免「應用外國語文」被「外國語文」先吃掉 */
const WORDS: [string, string][] = [
  ['電腦科學與人工智慧', '電腦AI'],
  ['人工智慧與資訊安全', 'AI資安'],
  ['資料科學暨大數據分析與應用', '資料科學'],
  ['工業工程與管理', '工工'],
  ['工業工程與經營資訊', '工工'],
  ['資訊科技與管理', '資科管'],
  ['資訊科技應用與管理', '資科管'],
  ['軟體工程與管理', '軟工'],
  ['材料科學與工程', '材料'],
  ['材料科學工程', '材料'],
  ['國際經營與貿易', '國貿'],
  ['電機資訊學院', '電資'],
  ['視覺傳達設計', '視傳'],
  ['數位多媒體設計', '數媒'],
  ['數位媒體設計', '數媒'],
  ['生物醫學工程', '醫工'],
  ['財務工程與精算數學', '財精'],
  ['資訊工程', '資工'],
  ['資訊管理', '資管'],
  ['資訊科學', '資科'],
  ['資訊傳播', '資傳'],
  ['電機工程', '電機'],
  ['電子工程', '電子'],
  ['機械工程', '機械'],
  ['化學工程', '化工'],
  ['土木工程', '土木'],
  ['光電工程', '光電'],
  ['通訊工程', '通訊'],
  ['環境工程', '環工'],
  ['外國語文', '外文'],
  ['中國文學', '中文'],
  ['中國語文', '中文'],
  ['英國語文', '英文'],
  ['英美語文', '英文'],
  ['日本語文', '日文'],
  ['應用外國語文', '應外'],
  ['應用外語', '應外'],
  ['應用英語', '應英'],
  ['應用日語', '應日'],
  ['應用日文', '應日'],
  ['企業管理', '企管'],
  ['財務金融', '財金'],
  ['財務管理', '財管'],
  ['國際企業', '國企'],
  ['國際貿易', '國貿'],
  ['應用數學', '應數'],
  ['應用化學', '應化'],
  ['應用物理', '應物'],
  ['工業設計', '工設'],
  ['生命科學', '生科'],
  ['生物科技', '生技'],
  ['醫學資訊', '醫資'],
  ['公共行政', '公行'],
  ['社會工作', '社工'],
  ['大眾傳播', '大傳'],
  ['廣播電視', '廣電'],
  ['運動管理', '運管'],
  ['餐旅管理', '餐旅'],
  ['觀光事業', '觀光'],
  ['物理治療', '物治'],
  ['職能治療', '職治'],
  ['人工智慧', 'AI'],
];

const SUFFIX = /(學士學位學程|學位學程|學士班|學程|系)$/;

const SORTED = [...WORDS].sort((a, b) => b[0].length - a[0].length);

function shortenPart(s: string): string {
  let out = s;
  for (const [a, b] of SORTED) out = out.split(a).join(b);
  out = out.replace(SUFFIX, '');
  // 物理學→物理、教育學→教育；大氣科學、數學、化學、臺灣文學等保留「學」
  out = out.replace(/(語文|中文|英文|日文|外文)學$/, '$1');
  if (out.length >= 3 && out.endsWith('學') && !/[科數化文哲醫美]學$/.test(out)) out = out.slice(0, -1);
  if (out.length > 5) out = out.replace(/[與暨及]/g, '');
  return out;
}

export function deptAbbr(dept: string, plan: string): string {
  if (plan === '資安外加') return '資安';
  // 「物理學系光電物理組」→ 主體「物理學系」＋組別「光電物理組」
  const m = /^(.+?系)(.+組)$/.exec(dept);
  if (m) return `${shortenPart(m[1])}${shortenPart(m[2].replace(/組$/, ''))}組`;
  return shortenPart(dept);
}

type P = { id?: string; school: string; dept: string; plan: string };

export const programAbbr = (p: P) => `${schoolAbbr(p.school)}${deptAbbr(p.dept, p.plan)}`;

/** 資安外加用的系所標籤：資訊工程學系→資工系、醫學資訊與創新應用學士學位學程→醫創學程 */
const SEC_CORE: [RegExp, string][] = [
  [/^人工智慧與資訊安全/, 'AI'],
  [/^醫學資訊與創新應用/, '醫創'],
  [/^科技學院/, ''],
];
const GROUP_CORE: Record<string, string> = { 數據科學與計算: '數據', 應用數學: '應數' };

export function securityLabel(dept: string): string {
  // 有組別時連同所屬系一起標：應用數學系數據科學與計算組 → 應數系數據組
  const g = /^(.+?系)(.+)組$/.exec(dept);
  if (g) return `${shortenPart(g[1])}系${GROUP_CORE[g[2]] ?? shortenPart(g[2])}組`;
  const kind = /學士學位學程|學位學程|學程$/.test(dept) ? '學程' : /學士班$/.test(dept) ? '班' : '系';
  let core = dept.replace(/(學士學位學程|學位學程|學程|學士班|學系|系)$/, '');
  for (const [re, to] of SEC_CORE) core = core.replace(re, to);
  core = shortenPart(core) || core;
  return /[A-Za-z]$/.test(core) ? `${core} ${kind}` : `${core}${kind}`;
}

const PLAN_TAG: Record<string, string> = { 願景計畫: '願景', 未公布: '未公布', '116未招生': '未招生' };

/**
 * 全體資料一起算簡稱，避免同名：
 * 1. 同校多個資安外加 → 輔大資安（資工系）、輔大資安（AI 學程）
 * 2. 同系不同計畫 → 海大資工、海大資工（願景）
 * 3. 仍重複 → 加流水號
 */
export function buildAbbrs(programs: P[]): Map<string, string> {
  const base = programs.map((p) => programAbbr(p));
  const groups = new Map<string, number[]>();
  base.forEach((b, i) => groups.set(b, [...(groups.get(b) ?? []), i]));
  const out = [...base];
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    for (const i of idx) {
      const p = programs[i];
      if (p.plan === '資安外加') out[i] = `${base[i]}（${securityLabel(p.dept)}）`;
      else if (PLAN_TAG[p.plan]) out[i] = `${base[i]}（${PLAN_TAG[p.plan]}）`;
    }
  }
  const seen = new Map<string, number>();
  out.forEach((a, i) => {
    const n = (seen.get(a) ?? 0) + 1;
    seen.set(a, n);
    if (n > 1) out[i] = `${a}（${n}）`;
  });
  return new Map(programs.map((p, i) => [p.id ?? String(i), out[i]]));
}
