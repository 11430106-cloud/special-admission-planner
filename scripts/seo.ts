/**
 * 建置後產生給搜尋引擎的靜態頁：
 * - dist/list.html            全部校系時程一覽
 * - dist/schools/<學校>.html  各校時程
 * - dist/privacy.html         隱私權說明，Google 登入的設定也連到這裡
 * - dist/sitemap.xml、dist/robots.txt
 * 內容與主程式同一份 programs.json，純 HTML、不需 JavaScript。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatUtc8 } from '../src/lib/dates';
import type { DateValue, Meta, Program, ProgramsFile } from '../src/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');
const SITE = (process.env.SITE_URL ?? 'https://11430106-cloud.github.io/special-admission-planner/').replace(/\/?$/, '/');

const file = JSON.parse(readFileSync(resolve(DIST, 'data/programs.json'), 'utf8')) as ProgramsFile;
const meta = JSON.parse(readFileSync(resolve(DIST, 'data/meta.json'), 'utf8')) as Meta;
const lastmod = meta.changedAt.slice(0, 10);
const updated = formatUtc8(meta.changedAt);

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const WEEK = '日一二三四五六';
const md = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEK[d.getUTCDay()]}）`;
};
const dateText = (v: DateValue) => {
  if (v.kind !== 'date') return esc(v.text || '未公告');
  const body = v.start === v.end ? md(v.start) : `${md(v.start)}～${md(v.end)}`;
  return v.tentative ? `${body}<small>暫定</small>` : body;
};
const schoolPath = (school: string) => `schools/${encodeURIComponent(school)}.html`;

// 依學校分組，學校依「最早報名開始」排序
const bySchool = new Map<string, Program[]>();
for (const p of file.programs) bySchool.set(p.school, [...(bySchool.get(p.school) ?? []), p]);
const firstReg = (list: Program[]) =>
  list.map((p) => (p.phases.register.kind === 'date' ? p.phases.register.start : '9999')).sort()[0];
const schools = [...bySchool.entries()].sort(
  (a, b) => firstReg(a[1]).localeCompare(firstReg(b[1])) || a[0].localeCompare(b[0], 'zh-Hant'),
);

const css = `
:root{--bg:#f7f5f0;--fg:#1d1c1a;--muted:#6c675e;--border:#d9d4c8;--surface:#eeebe3;--accent:#1d1c1a;--alert:#c23b22;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#171614;--fg:#e8e4da;--muted:#9b958a;--border:#36342f;--surface:#201f1c;--accent:#e8e4da;--alert:#e2674f;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 system-ui,-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}
main{max-width:1080px;margin:0 auto;padding:24px 16px 48px}a{color:var(--fg);text-underline-offset:3px}
h1,h2{font-family:"Noto Serif TC","Songti TC","PMingLiU",serif;font-weight:700;letter-spacing:.02em}
h1{font-size:26px;margin:0 0 6px;padding-bottom:8px;border-bottom:2px solid var(--fg)}h2{font-size:19px;margin:36px 0 6px}p{margin:4px 0}.muted{color:var(--muted);font-size:13px}
nav{display:flex;flex-wrap:wrap;gap:6px 14px;margin:16px 0;font-size:14px}
.wrap{overflow-x:auto;border-top:1.5px solid var(--fg);border-bottom:1px solid var(--border)}
table{width:100%;border-collapse:collapse;font-size:14px;min-width:720px}
th,td{padding:8px 10px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
td:nth-child(n+3){font-family:"IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:13px;font-variant-numeric:tabular-nums}
th{font-size:12px;color:var(--muted);font-weight:600}
td small{margin-left:4px;color:var(--muted);font-size:12px}tr:last-child td{border-bottom:0}
.cta{display:inline-block;margin-top:10px;padding:8px 14px;border-radius:2px;background:var(--accent);color:var(--bg);text-decoration:none;font-weight:600}
`;

const page = (o: { title: string; description: string; path: string; body: string; jsonld?: unknown }) => `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${SITE}${o.path}">
<link rel="icon" type="image/svg+xml" href="${SITE}favicon.svg">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400&family=Noto+Serif+TC:wght@700&display=swap">
<meta property="og:type" content="website">
<meta property="og:locale" content="zh_TW">
<meta property="og:site_name" content="特殊選才申請規劃助手">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${SITE}${o.path}">
<meta property="og:image" content="${SITE}og.png">
<meta name="twitter:card" content="summary_large_image">
${o.jsonld ? `<script type="application/ld+json">${JSON.stringify(o.jsonld)}</script>` : ''}
<style>${css}</style>
</head>
<body><main>${o.body}</main></body>
</html>
`;

const table = (list: Program[]) => `<div class="wrap"><table>
<thead><tr><th>系所</th><th>計畫類別</th><th>名額</th><th>簡章公告</th><th>報名</th><th>考試</th><th>放榜</th><th>簡章</th></tr></thead>
<tbody>
${list
  .map((p) => {
    const brochure = p.links.find((l) => l.category === 'brochure') ?? p.links[0];
    return `<tr><td>${esc(p.deptDisplay)}</td><td>${esc(p.plan)}</td><td>${esc(p.quotaText)}</td><td>${dateText(
      p.phases.announce,
    )}</td><td>${dateText(p.phases.register)}</td><td>${dateText(p.phases.exam)}</td><td>${dateText(
      p.phases.result,
    )}</td><td>${brochure ? `<a href="${esc(brochure.url)}" rel="nofollow noopener" target="_blank">連結</a>` : ''}</td></tr>`;
  })
  .join('\n')}
</tbody></table></div>`;

const sortDepts = (list: Program[]) =>
  [...list].sort(
    (a, b) =>
      (a.phases.register.kind === 'date' ? a.phases.register.end : '9999').localeCompare(
        b.phases.register.kind === 'date' ? b.phases.register.end : '9999',
      ) || a.deptDisplay.localeCompare(b.deptDisplay, 'zh-Hant'),
  );

const regRange = (list: Program[]) => {
  const ds = list.flatMap((p) => (p.phases.register.kind === 'date' ? [p.phases.register.start, p.phases.register.end] : []));
  if (!ds.length) return '報名日期尚未公告';
  ds.sort();
  return `報名 ${md(ds[0])}～${md(ds[ds.length - 1])}`;
};

const crumbs = (items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })),
});

// ── list.html ──
const total = file.programs.length;
const listBody = `
<h1>116 學年度特殊選才各校系時程一覽</h1>
<p class="muted">共 ${schools.length} 校、${total} 個校系（含資安外加、願景計畫）・資料更新 ${updated}（UTC+8）・日期以各校簡章為準</p>
<p><a class="cta" href="${SITE}">開啟互動甘特圖</a></p>
<nav aria-label="學校">${schools.map(([s]) => `<a href="#${encodeURIComponent(s)}">${esc(s)}</a>`).join('')}</nav>
${schools
  .map(
    ([s, list]) => `<section id="${encodeURIComponent(s)}">
<h2><a href="${schoolPath(s)}">${esc(s)}</a></h2>
<p class="muted">${esc(list[0].region)}・${esc(list[0].ownership)}・${list.length} 個校系・${regRange(list)}</p>
${table(sortDepts(list))}
</section>`,
  )
  .join('\n')}
<p class="muted">資料來源：整理試算表、教育部大學辦理特殊選才招生網站（srecruit.moe.edu.tw），每日自動同步。</p>`;

mkdirSync(resolve(DIST, 'schools'), { recursive: true });
writeFileSync(
  resolve(DIST, 'list.html'),
  page({
    title: '116 學年度特殊選才各校系時程一覽｜報名、考試、放榜日期',
    description: `116 學年度大學特殊選才 ${schools.length} 校、${total} 個校系（含資安外加、願景計畫）的簡章公告、報名、考試、放榜日期與招生名額一覽，每日自動更新。`,
    path: 'list.html',
    body: listBody,
    jsonld: crumbs([
      ['特殊選才申請規劃助手', SITE],
      ['全部校系時程一覽', `${SITE}list.html`],
    ]),
  }),
);

// ── schools/*.html ──
for (const [s, list] of schools) {
  const sorted = sortDepts(list);
  const sec = list.filter((p) => p.plan === '資安外加').length;
  const body = `
<p class="muted"><a href="${SITE}">特殊選才申請規劃助手</a> ／ <a href="${SITE}list.html">全部校系</a></p>
<h1>${esc(s)} 116 學年度特殊選才時程</h1>
<p class="muted">${esc(list[0].region)}・${esc(list[0].ownership)}・${list.length} 個校系${sec ? `（資安外加 ${sec}）` : ''}・${regRange(list)}・資料更新 ${updated}（UTC+8）</p>
<p><a class="cta" href="${SITE}">在甘特圖中查看與加入觀察清單</a></p>
${table(sorted)}
<p class="muted">日期以${esc(s)}招生簡章為準。</p>`;
  writeFileSync(
    resolve(DIST, 'schools', `${s}.html`),
    page({
      title: `${s} 116 學年度特殊選才報名日期與時程`,
      description: `${s} 116 學年度特殊選才共 ${list.length} 個校系${sec ? `（含資安外加 ${sec} 個）` : ''}，${regRange(list)}；各系考試、放榜日期與招生名額，每日自動更新。`,
      path: schoolPath(s),
      body,
      jsonld: crumbs([
        ['特殊選才申請規劃助手', SITE],
        ['全部校系時程一覽', `${SITE}list.html`],
        [s, `${SITE}${schoolPath(s)}`],
      ]),
    }),
  );
}

// ── privacy.html ──
writeFileSync(
  resolve(DIST, 'privacy.html'),
  page({
    title: '隱私權說明｜特殊選才申請規劃助手',
    description: '特殊選才申請規劃助手會存哪些資料、傳到哪裡，以及怎麼刪除。',
    path: 'privacy.html',
    body: `
<p class="muted"><a href="${SITE}">特殊選才申請規劃助手</a></p>
<h1>隱私權說明</h1>
<h2>不登入</h2>
<p>觀察清單、待辦清單和備註只存在這台裝置的瀏覽器。</p>
<h2>登入</h2>
<p>用 Google 登入時，會存帳號的名稱、電子郵件和大頭貼網址，用來辨認是誰。</p>
<p>觀察清單、待辦清單、備註、放上去的雲端連結，還有最近 10 次修改前的內容，會存在 Supabase 的資料庫，用來同步手機和電腦。其他使用者看不到。</p>
<h2>麥克風、訊息框、簡章和說明的提問</h2>
<p>錄音、打的字、上傳的簡章文字和提問，會經過 OpenRouter 傳給 AI 模型處理。整理進度時，也會傳觀察清單裡的校系和待辦。網站不會存錄音和簡章檔案，只記錄使用時間和花費，用來控制每天的次數。</p>
<h2>Google 日曆</h2>
<p>按「連結 Google 日曆」才會要求權限。網站會讀日曆的名稱清單，並新增、修改自己建立的「特殊選才申請規劃 116」日曆，不會讀取其他日曆的行程。</p>
<p>授權憑證存在資料庫，只用來更新這個日曆，按「解除連結」就會刪除並撤銷授權。從 Google 拿到的資料不會賣給別人，也不會拿去做廣告或訓練 AI。</p>
<h2>刪除資料</h2>
<p>要刪除帳號和全部資料，到 <a href="https://github.com/11430106-cloud/special-admission-planner/issues">GitHub</a> 留言。留言是公開的，不要寫個人資料。</p>`,
  }),
);

// ── sitemap.xml、robots.txt ──
const urls = [SITE, `${SITE}list.html`, `${SITE}privacy.html`, ...schools.map(([s]) => `${SITE}${schoolPath(s)}`)];
writeFileSync(
  resolve(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`,
);
writeFileSync(resolve(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);

console.log(`SEO：list.html、${schools.length} 個學校頁、sitemap（${urls.length} 個網址）`);
