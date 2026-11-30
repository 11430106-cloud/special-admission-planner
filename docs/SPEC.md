# SPEC：116 學年度特殊選才動態甘特圖

> 對應 [PRD.md](PRD.md) v0.1。本文件描述實作方式；需求以 PRD 為準。

---

## 1. 架構總覽

```
 Google 試算表 ──(CSV export, 每天)──┐
 教育部特殊選才網站 ──(HTML, 每天)──┴──► GitHub Actions: sync
                                              │ scripts/sync.ts
                                              │  ├─ 下載 CSV
                                              │  ├─ 解析 / 正規化 / 驗證
                                              │  └─ 與舊資料比對 → changelog
                                              ▼
                                    public/data/programs.json
                                    public/data/meta.json
                                              │ 有變更才 commit
                                              ▼
                                   build (Vite) ──► GitHub Pages
                                              │
                          瀏覽器 ◄─────────────┘
                           ├─ 讀 programs.json
                           ├─ cookie：篩選 / 關注 / 主題
                           └─ Google Identity Services ─► Calendar API
```

- **純靜態網站**，無後端。所有資料在 build 時已是 JSON。
- 瀏覽器**不直接**讀 Google 試算表（避免 CORS、速率限制、試算表格式變動直接打壞前端）。

## 2. 技術選型

| 層 | 選擇 | 理由 |
|---|---|---|
| 建置 | Vite 6 + TypeScript 5（strict） | 快、靜態輸出、`base` 可設 Pages 子路徑 |
| UI | Preact 10 + `@preact/signals` | 篩選狀態多、bundle 小（~5KB） |
| 樣式 | 原生 CSS + CSS 變數（無框架） | 五種主題以變數切換；甘特圖需要精準控制 |
| 甘特圖 | 自製（HTML + CSS grid / absolute 定位） | 需求單純，現成套件對 sticky 欄、RWD、主題支援差 |
| CSV 解析 | `papaparse`（sync 腳本用） | 處理儲存格內換行與引號 |
| Cookie 壓縮 | 無，改用短 ID（見 §6） | 維持 ASCII，免額外套件 |
| 日曆 | Google Identity Services（GIS）token client + Calendar REST v3 | 純前端 OAuth，不需後端 |
| 測試 | Vitest（解析、篩選、日期）+ Playwright（RWD、主題、冒煙） | |
| 執行環境 | Node 22 | |

## 3. 專案結構

```
special-admission-gantt/
├─ docs/
│  ├─ PRD.md
│  └─ SPEC.md
├─ .github/workflows/
│  └─ sync-and-deploy.yml
├─ scripts/
│  ├─ sync.ts            # 下載 + 解析 + 寫 JSON + changelog
│  └─ parse.ts           # 純函式解析器（前後端共用型別）
├─ src/
│  ├─ main.tsx
│  ├─ types.ts           # Program、Phase 等共用型別
│  ├─ state/
│  │  ├─ store.ts        # signals：data、filters、watchlist、ui
│  │  ├─ filter.ts       # 篩選邏輯（純函式）
│  │  └─ persist.ts      # cookie 讀寫、匯出匯入
│  ├─ gantt/
│  │  ├─ Gantt.tsx       # 外層捲動容器、表頭、今天線
│  │  ├─ Row.tsx         # 一列：資訊欄 + 時間軸
│  │  ├─ scale.ts        # 日期 ↔ px 換算
│  │  └─ status.ts       # 依今天計算狀態徽章與排序鍵
│  ├─ filters/FilterPanel.tsx
│  ├─ calendar/
│  │  ├─ gcal.ts         # GIS 授權、日曆同步
│  │  ├─ ics.ts          # .ics 產生
│  │  └─ events.ts       # Program → CalendarEvent[]
│  ├─ theme/theme.ts
│  └─ styles/*.css
├─ public/data/
│  ├─ programs.json
│  └─ meta.json
├─ tests/
├─ index.html
├─ vite.config.ts
└─ package.json
```

## 4. 資料來源與解析

### 4.1 來源

```
https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/export?format=csv&gid=118750433
```

試算表需維持「知道連結者可檢視」。ID 與 gid 放在 repo 的 Actions variables（`SHEET_ID`、`SHEET_GID`），不寫死在程式。

### 4.2 原始欄位（2026-10-04 實測，967 列）

`區域別, 立別, 學校, 系所, 學群, 計畫類別, 系所招生對象, 招生名額, 考試項目, 簡章公告, 報名日期, 考試日期, 放榜日期, 相關連結, 備註`

sync 腳本先驗證**表頭完全符合**上列 15 欄（順序可不同），缺欄即失敗。

### 4.3 實測值格式與解析規則

| 欄位 | 觀察到的格式 | 解析 |
|---|---|---|
| 區域別 | 北區 / 中區 / 南區 / 東區 | 列舉，其他值 → 驗證失敗 |
| 立別 | 國立 / 私立 | 列舉 |
| 計畫類別 | 特殊選才 / 願景計畫 / 資安外加 / 未公布 / 116未招生 | 列舉；新值 → 警告但不失敗，歸入「其他」 |
| 學群 | `資訊學群、工程學群`、`待查`、空字串 | 以 `、,，` 分割、trim、去空；空 → `["待查"]` |
| 招生名額 | 整數 / `未公布` | `/^\d+$/` → number，否則 `null` 並保留 `quotaText` |
| 簡章公告 | `2026/10/01`、`2026/9/11  ★`、`未公布`、`已公告` | 單日 |
| 報名日期 | `2026/11/11 ~ 2026/11/20 ★`、`未公告`、`116未招生` | 區間 |
| 考試日期 | 單日 或 區間，可帶 ★ | 單日或區間 |
| 放榜日期 | 單日，可帶 ★，月日可為 1 位數 | 單日 |
| 相關連結 | 多行，每行 `標籤 ( URL )` | 見 4.4 |

**日期解析器**（`parseDateField(raw): DateValue`）：

```ts
type DateValue =
  | { kind: 'date';  start: string; end: string; tentative: boolean } // ISO yyyy-mm-dd；單日 start===end
  | { kind: 'pending'; text: string }      // 未公告 / 未公布
  | { kind: 'announced'; text: string }    // 已公告（有公告但無日期）
  | { kind: 'not-offered'; text: string }  // 116未招生
  | { kind: 'invalid'; text: string };     // 無法解析，保留原文
```

規則：
1. `tentative = raw.includes('★')`；然後移除 `★` 與所有空白。
2. 依 `~`（含全形 `～`）分割為 1 或 2 段。
3. 每段比對 `/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/`，補零成 ISO，並以 `Date.UTC` 回推驗證（擋掉 2/30）。
4. 區間 `end < start` → `invalid`。
5. 非日期：`/未(公告|公布)/` → pending；`已公告` → announced；`/未招生/` → not-offered；其他 → invalid。
6. `invalid` 不使 sync 失敗，但計入警告；警告數 > 總列數 5% 時 sync 失敗（防止格式整個變掉）。

### 4.4 相關連結解析

每行比對 `/^(.*?)\s*\(\s*(https?:\/\/\S+?)\s*\)\s*$/`：

```ts
links: { label: string; url: string }[]
brochureUrl: string | null  // label 含「簡章」的第一個；否則 links[0]；否則 null
```

URL 只接受 `http:`/`https:`，前端以 `rel="noopener noreferrer" target="_blank"` 開啟。

### 4.5 系所顯示名稱

```ts
function deptDisplayName(dept: string, plan: string): string {
  if (plan === '資安外加') return `${dept}資安外加`;   // 資訊工程學系 → 資訊工程學系資安外加
  return dept;                                         // 含「資安/資訊安全」的系所自然成為獨立選項
}
const isSecurityDept = (dept: string) => /資安|資訊安全|網路安全/.test(dept);
```

`isSecurityDept` 或 `plan === '資安外加'` 的列加上 `security: true`，篩選面板的系所清單提供「資安相關」快捷群組。

### 4.6 穩定 ID

關注清單與日曆事件都依賴 ID，資料更新後必須不變：

```ts
baseKey = `${學校}|${系所}|${計畫類別}`
id      = base36(fnv1a32(baseKey)).padStart(7,'0')          // 7 字元 ASCII
// 同一 baseKey 出現多次（實測：臺南大學資工×2、暨南科技學院學士班×3）
// 依出現順序第 2 筆起加尾碼：id + '-' + n
```

- 計畫類別納入 key：同校同系的「特殊選才」與「資安外加」是不同列。
- 計畫類別從「未公布」變成「特殊選才」時 ID 會變 → sync 時以 `學校|系所` 做二次比對，若舊 ID 唯一對應到新 ID，寫入 `meta.json` 的 `idAliases: { old: new }`，前端載入 cookie 時自動遷移。
- 建置時檢查 hash 碰撞，碰撞即失敗。

### 4.7 輸出格式

`public/data/programs.json`：

```ts
interface ProgramsFile {
  version: 1;
  generatedAt: string;          // ISO，UTC
  sourceHash: string;           // CSV 內容 sha256，用於判斷是否變更
  options: {                    // 篩選選項，value → token（6 字元，cookie 用）
    region: Option[]; ownership: Option[]; school: Option[];
    dept: Option[]; cluster: Option[]; plan: Option[];
  };
  programs: Program[];
}
interface Option { token: string; label: string; count: number }

interface Program {
  id: string;
  region: '北區'|'中區'|'南區'|'東區';
  ownership: '國立'|'私立';
  school: string;
  dept: string;                 // 原始系所
  deptDisplay: string;          // 4.5 規則，列表顯示用
  deptGroup: string;            // 篩選用：資安外加一律為「資安外加」，其他同 dept
  clusters: string[];
  plan: string;
  security: boolean;
  target: string;               // 系所招生對象（原文，保留換行）
  quota: number | null;
  quotaText: string;
  examItems: string;            // 考試項目（原文）
  phases: {
    announce: DateValue;        // 簡章公告
    register: DateValue;        // 報名日期
    exam: DateValue;            // 考試日期
    result: DateValue;          // 放榜日期
  };
  brochureUrl: string | null;
  links: { label: string; url: string }[];
  note: string;                 // 備註
}
```

`public/data/meta.json`：

```ts
interface Meta {
  checkedAt: string;            // 最後一次執行 sync 的時間
  changedAt: string;            // 最後一次資料實際變更的時間
  rowCount: number;
  warnings: { row: number; field: string; value: string }[];
  idAliases: Record<string, string>;
  changelog: ChangeEntry[];     // 保留最近 30 天
}
interface ChangeEntry {
  at: string; id: string; school: string; deptDisplay: string;
  kind: 'added' | 'removed' | 'changed';
  fields?: { field: string; from: string; to: string }[];
}
```

## 4.8 教育部網站（參考來源）

- 來源：`https://srecruit.moe.edu.tw/`，首頁 GET 即列出全部資料（約 3.6MB HTML，`#school-table`）。
- 結構：每個系所為一組 `<tr>`；第一個計畫列 7 格（學校、系所 `rowspan=3N`、計畫類別、招生對象、名額、考試項目、日程），同系所的後續計畫列 5 格。每個計畫後接兩列：聯絡人＋連結、備註。
- 解析器：`scripts/moe.ts`（cheerio）。解析不到 100 筆視為格式變更並改用快取 `data/moe-cache.json`。
- 合併：以 `學校|系所|計畫類別` 對應；找不到時若同校同系只有一筆則退而對應。
  - 連結：以正規化網址（https、去尾斜線、小寫）去重後合併，`source: 'moe'`。
  - 日期：兩邊皆有日期且不同 → 寫入 `moe.diffs`，前端詳情提示；試算表為 pending/announced 而教育部有日期 → 採用教育部日期並記入 diffs；試算表標★暫定而教育部為確定日期 → 採用教育部日期。
- 連結分類（`categorizeLink`）：含「簡章」→ 招生簡章；「報名/系統/查詢」→ 報名系統；「招生/入學/選才」→ 招生資訊；「系/學程/學院/學士班/介紹」→ 學系網站；其他。
- 前端「連結」按鈕開啟彈出視窗，依分類分組列出，每組顯示來源標籤，最後固定附上教育部網站。

### 4.9 資料品質檢查

- 同列某階段日期與其他階段中位數差距 > 200 天 → 記為警告「疑似年份錯誤」並寫入 `program.suspect`，詳情中標示（實測：逢甲大學簡章公告寫成 2025/09/24）。
- 時間軸範圍以 1%～99% 分位數 ±45 天計算，避免單筆錯誤拉長整條時間軸。

## 5. 同步排程（GitHub Actions）

`.github/workflows/sync-and-deploy.yml`：

```yaml
name: sync-and-deploy
on:
  schedule:
    - cron: '7 19 * * *'        # UTC 19:07 = 台北 03:07，每天一次（避開整點尖峰延遲）
  workflow_dispatch:            # 手動立即同步
  push:
    branches: [main]

permissions:
  contents: write
  pages: write
  id-token: write

concurrency: { group: pages, cancel-in-progress: false }

jobs:
  sync:
    if: github.event_name != 'push'
    runs-on: ubuntu-latest
    outputs:
      changed: ${{ steps.commit.outputs.changed }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run sync
        env:
          SHEET_ID:  ${{ vars.SHEET_ID }}
          SHEET_GID: ${{ vars.SHEET_GID }}
      - id: commit
        run: |
          if git diff --quiet -- public/data/programs.json; then
            echo "changed=false" >> "$GITHUB_OUTPUT"
            git checkout -- public/data/meta.json   # 只更新 checkedAt 時不 commit
          else
            git config user.name  "github-actions[bot]"
            git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
            git add public/data
            git commit -m "chore(data): sync sheet $(date -u +%F)"
            git push
            echo "changed=true" >> "$GITHUB_OUTPUT"
          fi

  deploy:
    needs: [sync]
    # 用 GITHUB_TOKEN push 的 commit 不會觸發其他 workflow，因此在同一個 workflow 內部署
    if: always() && (github.event_name == 'push' || needs.sync.outputs.changed == 'true')
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: '${{ steps.d.outputs.page_url }}' }
    steps:
      - uses: actions/checkout@v4
        with: { ref: main }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci && npm test && npm run build
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
      - id: d
        uses: actions/deploy-pages@v4
```

`npm run sync` 行為：

1. 下載 CSV（timeout 30s，重試 3 次，指數退避）。
2. 回應不是 `text/csv` 或內容以 `<!DOCTYPE` 開頭（試算表被關閉共用時會回 HTML 登入頁）→ 失敗。
3. 計算 `sourceHash`，與現有檔案相同 → 只更新 `meta.checkedAt`，結束。
4. 解析 + 驗證（§4.3），失敗 → exit 1，**不覆寫任何檔案**。
5. 列數比上次少超過 20% → 失敗（防止誤抓到空表）。可用 `FORCE=1` 手動略過。
6. 與舊 `programs.json` 依 ID 比對產生 changelog，計算 `idAliases`。
7. 寫檔（JSON 排序穩定，key 固定順序，確保 diff 可讀）。

失敗時 Actions 會寄信給 repo 擁有者（GitHub 預設行為）。

## 6. 狀態與 Cookie

### 6.1 狀態（signals）

```ts
data: ProgramsFile | null
meta: Meta | null
filters: { sel: Record<Dimension, token[]>; showNotOffered: boolean }
query: string                // 搜尋框，不存 cookie
watchlist: ProgramId[]       // 觀察清單
compact: boolean             // 濃縮模式
sidebarOpen / sidebarPref: boolean
scale: 'week' | 'month'
theme: 'system' | 'light' | 'dark' | 'tea' | 'lemon-tea'
today: string                // UTC+8 的今天
```

### 6.2 篩選演算法

```ts
function matches(p: Program, f: Filters, tok: TokenIndex): boolean {
  const dim = (sel: Set<string>, values: string[]) =>
    sel.size === 0 || values.some(v => sel.has(tok(v)));        // 同維度 OR；未勾 = 不限
  return dim(f.region,    [p.region])
      && dim(f.ownership, [p.ownership])
      && dim(f.school,    [p.school])
      && dim(f.dept,      [p.deptDisplay])
      && dim(f.cluster,   p.clusters)                            // 多值任一命中
      && dim(f.plan,      [p.plan])
      && (f.showNotOffered || p.plan !== '116未招生')
      && (!f.q || fuzzy(`${p.school}${p.deptDisplay}`, f.q));  // 不同維度 AND
}
```

**選項連動**：每個維度的可選清單 = 「套用其他維度後」剩餘資料中出現的值（facet 計數），選項旁顯示筆數；計數為 0 的已勾選項保留顯示但灰階，避免使用者找不到已勾的東西。

### 6.3 Cookie 格式

- 名稱 `sag_v1`，ASCII only。
- 值：以 `.` 分隔的區段，每段 `key:token,token,...`

```
r:ab12cd,ef34gh.o:xx11yy.s:.d:k9a8b7.c:.p:.f:0a1b2c3,0z9y8x7-2.v:f.t:s.z:m.n:0
```

| key | 內容 |
|---|---|
| r o s d c p | 六個篩選維度的 token 清單 |
| f | 觀察清單 program ID |
| b | 桌機側欄開合：`1` / `0` |
| k | 濃縮模式：`1` |
| t | theme：`s` 系統 / `l` 淺 / `d` 深 / `b` 特上紅茶 / `y` 特上檸檬紅茶 |
| z | scale：`w` / `m` |
| n | showNotOffered：`0` / `1` |

- token = `base36(fnv1a32(label)).slice(0,6)`，由 sync 腳本產出並放入 `options`。
- 完整設定保存在 localStorage `sag_settings_v1`，含備審連結、自訂費用及精簡設定字串。cookie 為相容備份，超過 3800 字元時由 localStorage 保存，觀察清單上限維持 400 個。
- 屬性：`Max-Age=31536000; Path=<vite base>; SameSite=Lax; Secure`。
- 讀取或匯入時以 `sanitizeSelection` 對照目前 `options` 丟掉不存在的 token 並去重（資料或分組規則改變後，舊 cookie 不會留下取消不掉的條件）；觀察清單 ID 先經 `idAliases` 轉換，找不到的丟棄。
- 篩選面板中已勾選的選項永遠列在該區最前面，不受區內搜尋與筆數影響。
- 寫入：狀態變更後 debounce 300ms，頁面隱藏或離開時立即保存。載入時優先讀取完整設定，舊版 cookie、`sag_portfolio` 與 `sag_fee_override` 會一起遷移。

### 6.4 匯出 / 匯入

匯出連結使用 `#s=` 加上經百分比編碼的版本 1 JSON，包含精簡設定、備審連結與自訂報名費。匯入先驗證整份內容並確認可保存，再套用設定。舊版精簡連結仍可使用。開啟設定網址時會先詢問是否覆蓋設定，無效內容顯示匯入失敗。清除所有設定會一併移除舊版儲存資料並重設顯示偏好。

## 7. 甘特圖

### 7.1 時間範圍與比例

- 範圍：`min(所有日期) - 7 天` 到 `max(所有日期) + 14 天`，並保證包含今天。實測資料約 2026-08-31 ～ 2027-01。
- 比例：`week` 刻度 `pxPerDay = 28`；`month` 刻度 `pxPerDay = 8`。手機（< 640px）預設 `month`。
- `x(date) = (daysBetween(rangeStart, date)) * pxPerDay`；區間寬 = `(end - start + 1) * pxPerDay`，最小 `pxPerDay`。
- 時區固定 UTC+8：`todayTaipei = new Date(Date.now() + 8h).toISOString().slice(0,10)`；顯示時間用 `formatUtc8`；sync 寫入的時間戳為 `YYYY-MM-DDTHH:mm:ss+08:00`。不依賴瀏覽器時區或時區資料庫。

### 7.2 版面

```
┌──────────────── 單一捲動容器（overflow: auto）────────────────┐
│ ┌───────────────┬──────────────────────────────────────────┐ │
│ │ 表頭(sticky   │ 月份 / 週 刻度 (sticky top)              │ │
│ │ top+left)     │                                          │ │
│ ├───────────────┼───────────────│──────────────────────────┤ │
│ │ 資訊欄        │ ◆   ▬▬▬▬▬     │ ▬▬   ◆                   │ │
│ │ (sticky left) │               │今天線(absolute, 全高)     │ │
│ └───────────────┴───────────────┴──────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

- 一個捲動容器，左欄 `position: sticky; left: 0`，表頭 `position: sticky; top: 0`，保證列高對齊。
- 列高固定 44px（手機 52px，兩行文字）。
- 列渲染：直接渲染全部列（約 1000 列實測流暢）。不使用 `content-visibility`，因其會讓每列形成獨立堆疊層，造成 sticky 欄與今天線的層級錯亂、篩選後空白。
- 今天線畫在每列時間軸的背景層（`--today-x`），因此不會蓋到左側資訊欄。
- 週末背景淡色；每月 1 日畫格線。

### 7.3 階段樣式

階段以形狀區分，只用主題色、文字色、淡灰三種顏色：

| 階段 | 形狀 | 顏色 |
|---|---|---|
| announce 簡章公告 | 空心圓 12px | 邊框 `--muted` |
| register 報名 | 實心長條（單日為方塊） | `--accent`，條內文字 `--accent-fg` |
| exam 考試 | 淺色長條 + 外框（單日為方塊） | 底 `--accent-soft`、框 `--accent` |
| result 放榜 | 實心菱形 12px | `--fg` |

- `tentative: true` → 整個標記 `opacity: .5`（圖例「暫定」同樣呈現）。
- 長條寬度 ≥ 56px 時，報名、考試條內顯示文字標籤；否則僅 tooltip。
- `pending` / `announced`：在今天線右側顯示灰字「尚未公告」。
- `not-offered`：整列 `opacity: .5`，顯示「本年度未招生」。
- 每個標記 `aria-label="報名 2026/11/11 ~ 2026/11/20（暫定）"`。
- 狀態文字一律灰色（`--muted`），只有緊急（報名剩 3 天內）為 `--alert`。

### 7.4 今天線與自動捲動

- 今天線為絕對定位的 2px 紅線 + 頂部日期標籤，z-index 高於長條。
- 首次渲染後：`scroller.scrollLeft = x(today) - (scroller.clientWidth - infoColWidth) * 0.25`。
- 「回到今天」按鈕執行同一計算，`behavior: 'smooth'`。
- `setInterval(60_000)` 比對 Taipei 日期，變更時更新 `today` signal → 今天線、狀態徽章、排序重算。`visibilitychange` 回到前景時也立即檢查。

### 7.5 「接下來」狀態與排序（`status.ts`）

每列在學校名稱下方（平板、手機為「學校・狀態」）顯示接下來即將發生的事，依今天 `t` 取第一個符合：

| 條件 | 顯示 | 顏色 | 排序 key |
|---|---|---|---|
| not-offered | 本年度未招生 | 灰 | 最後 |
| 四階段皆無日期 | 尚未公告 | 灰 | 近最後 |
| t ≤ 公告日 | 剩 N 天簡章公告（當天：今天簡章公告） | 灰 | 公告日 |
| t < 報名開始 | 剩 N 天開放報名 | 灰 | 報名開始 |
| 報名期間 | 報名中，剩 N 天截止／今天報名截止 | 3 天內警示色，否則灰 | 報名截止 |
| t < 考試開始 | 剩 N 天考試 | 灰 | 考試開始 |
| 考試期間 | 考試中，剩 N 天結束／今天考試 | 灰 | 考試結束 |
| t ≤ 放榜日 | 剩 N 天放榜（當天：今天放榜） | 灰 | 放榜日 |
| 放榜後 | 已放榜 | 灰 | 已放榜區 |
| 報名已截止但後續日期未公告 | 報名已截止，待公告考試日期 | 灰 | 已放榜區 |

`urgency` 排序 = key 升冪，同值依學校、系所。

### 7.5-1 考試撞期（`lib/clash.ts`）

- 對象：觀察清單內、考試為日期且尚未考完的系所。考試期間超過 7 天（各系自訂的長區間）不判斷。
- 兩系考試日期重疊時提醒。兩者皆為正式單日日期 → 「同日考試」，含區間或暫定日期 → 「日期可能重疊」。
- 互相重疊的系串成一組，依考試日期排序。
- 頂列在日期重疊時顯示「撞期 N」（N = 組數，含正式同日考試時為朱紅），點開列出各組與各系考試日期。
- 甘特圖：狀態後加「同日考試／日期可能重疊」，考試標記加朱紅框，提示文字列出日期重疊的系。
- 跳出撞期視窗的時機：
  - 每天第一次開啟且有撞期（最後提醒日期存 localStorage `sag_clash_seen`）；視窗可勾「不再每日通知」，設定中可再開啟（cookie `x:0`）。
  - 每次加入觀察清單造成撞期：只列與新加入系所相關的組，新加入的粗體，另可切換看全部。
- 頂列「撞期 N」按鈕與甘特圖列上的撞期標記一直顯示。
- 簡章核對：`data/brochure-exam.json` 逐份核對簡章的考試日期，優先於試算表與教育部；`none` 表示只審書面資料、不面試，不計入撞期。學校層級可另列 `schedule`（簡章重要日程表的簡章公告、報名、放榜），套用到該校列出的校系。

### 7.6 詳情面板

點擊列（或 Enter 鍵）：桌機為右側抽屜，手機為底部抽屜。內容：計畫類別、招生對象、名額、考試項目、四個階段日期（含暫定標記）、所有連結、備註、「加到 Google 日曆」單筆連結（§8.4）、「加入／移出觀察清單」按鈕。

## 8. Google 日曆同步

### 8.1 設定

- 在 Google Cloud Console 建立 OAuth 2.0「網頁應用程式」用戶端；授權 JavaScript 來源 = Pages 網域（例：`https://<user>.github.io`）。
- Client ID 以 `VITE_GOOGLE_CLIENT_ID` 在 build 時注入（非機密，可公開）。
- OAuth 同意畫面：外部、測試模式，將使用者 Email 加入測試名單。
- Scope：優先 `https://www.googleapis.com/auth/calendar.app.created`（只能存取本 app 建立的日曆，權限最小）。若該 scope 不可用，退回 `https://www.googleapis.com/auth/calendar`。

### 8.2 流程

```ts
// 1. 載入 https://accounts.google.com/gsi/client
// 2. 取得 token（只放記憶體，不寫 cookie / storage）
const client = google.accounts.oauth2.initTokenClient({
  client_id, scope, callback: onToken,
});
client.requestAccessToken({ prompt: '' });   // 首次會跳同意視窗

// 3. 找 / 建專用日曆
//    GET  /users/me/calendarList → 找 summary === '特殊選才時程 116'
//    沒有 → POST /calendars { summary, timeZone: 'Asia/Taipei' }
//    calendarId 記在 cookie（key: g）以便下次直接用；失效時重新尋找

// 4. 取既有事件
//    GET /calendars/{id}/events?privateExtendedProperty=app%3Dsag&maxResults=2500
//    建 map: key = `${programId}:${phase}` → event

// 5. 產生目標事件（§8.3），diff：
//    目標有、既有無   → POST insert
//    兩者皆有且內容不同 → PATCH（比對 summary/description/start/end）
//    既有有、目標無   → DELETE（使用者取消關注的）
// 6. 併發 4，429/403 rateLimitExceeded 以指數退避重試最多 5 次
// 7. 顯示結果：新增 N、更新 N、刪除 N、失敗 N
```

### 8.3 事件對應（`events.ts`）

```ts
function toEvents(p: Program): GEvent[]  // 只對 kind === 'date' 的階段產生
```

| 欄位 | 值 |
|---|---|
| summary | `[報名] 國立臺灣大學 資訊工程學系資安外加`；暫定加後綴 ` (暫定)` |
| start / end | 全天事件 `{ date }`；**end 為 exclusive，需 +1 天** |
| description | 名額、計畫類別、簡章連結、備註、「資料來源：<網站網址>」 |
| extendedProperties.private | `{ app: 'sag', pid: p.id, phase: 'register' }` |
| reminders | register 階段：`useDefault:false, overrides:[{method:'popup',minutes:3*1440},{method:'popup',minutes:1440}]`（相對事件開始；另建一個「報名截止」單日事件放在 register.end 以便提醒截止日）；其他階段 useDefault |
| colorId | announce `7`、register `11`、exam `5`、result `10` |

因此每個系所最多 5 個事件：公告、報名期間、報名截止、考試、放榜。

同步範圍：觀察清單；為空時用目前篩選結果；> 150 個系所時要求先縮小範圍。

### 8.4 備援

- **.ics 下載**（`ics.ts`）：RFC 5545，`VEVENT` 以 `UID:${pid}-${phase}@sag` 確保重複匯入時多數行事曆會覆蓋；全天事件 `DTSTART;VALUE=DATE`；`VALARM` 對截止日；文字依規範跳脫 `,;\` 與換行、75 octet 折行；檔名 `特殊選才時程-YYYYMMDD.ics`。
- **單筆連結**：
  `https://calendar.google.com/calendar/render?action=TEMPLATE&text=…&dates=20261111/20261121&details=…`（end exclusive）。

## 9. 主題

### 9.1 主題清單

| 值 | 名稱 | 底色系 | cookie |
|---|---|---|---|
| `system` | 跟隨系統（預設） | 依 `prefers-color-scheme` | `s` |
| `light` | 淺色 | 淺 | `l` |
| `dark` | 深色 | 深 | `d` |
| `tea` | 特上紅茶 | 淺（暖） | `b` |
| `lemon-tea` | 特上檸檬紅茶 | 淺（暖亮） | `y` |

### 9.2 套用方式

- `index.html` `<head>` 內聯腳本（< 1KB）在 CSS 前執行：讀 cookie `t` → 非 `system` 時設 `document.documentElement.dataset.theme = 'light'|'dark'|'tea'|'lemon-tea'`；`system` 則不設，交給 media query。
- 同時更新 `<meta name="theme-color">` 為該主題的 `--bg`，讓手機瀏覽器網址列同色。
- 所有元件只用 CSS 變數，不得在元件內寫死顏色；新增主題 = 新增一組變數。

### 9.3 色票（CSS 變數）

設計方向為「紙本時刻表」：紙色底、墨色主色、朱紅只用於今天與緊急；標題與月份用明體（Noto Serif TC），日期與數字用等寬字（IBM Plex Mono）；圓角 3px 以內，以細線與 3px 硬陰影分層，不用柔和大陰影；圖示按鈕無框。

基本 9 色，另有 `--head-bg`、`--head-fg`（頂列）與 `--today`（今天線），預設分別等於 `--bg`、`--fg`、`--alert`：

| 變數 | 淺色 | 深色 | 特上紅茶 | 特上檸檬紅茶 |
|---|---|---|---|---|
| `--bg` | #f7f5f0 | #171614 | #fff8f3 | #fffceb |
| `--surface` | #eeebe3 | #201f1c | #fdeae0 | #fff4c2 |
| `--border` | #d9d4c8 | #36342f | #f4d4c5 | #f1e19a |
| `--fg` | #1d1c1a | #e8e4da | #3a1a10 | #1f2b4a |
| `--muted` | #6c675e | #9b958a | #84574a | #66654f |
| `--accent` | #1d1c1a | #e8e4da | #d9431f | #1d4fa3 |
| `--accent-fg` | #f7f5f0 | #171614 | #ffffff | #ffffff |
| `--accent-soft` | #f7f5f0 | #171614 | #fbd2c0 | #fcd940 |
| `--alert` | #c23b22 | #e2674f | #a8200f | #d6361f |
| `--head-bg` | = bg | = bg | #d9431f | #f9cd1c |
| `--head-fg` | = fg | = fg | #ffffff | #1d4fa3 |
| `--today` | = alert | = alert | #2f8f3a | #2f8f3a |

- 紅茶系顏色取自瓶身照片：紅茶瓶身紅橘、檸檬茶瓶身黃與藍色字樣、兩者共有的茶葉綠。今天線用茶葉綠，避免與紅橘主題色或警示紅混淆。
- 不使用任何品牌的 Logo、字樣或包裝圖案；全站不使用 emoji。

### 9.4 切換 UI

- 表頭右側主題按鈕開啟選單，列出五個選項，每項左側顯示該主題的三色預覽（底色、淡主題色、主題色）。
- 選單為 `role="menu"` / `menuitemradio`，`aria-checked` 標示目前主題，可用方向鍵操作。
- 選擇後立即套用並寫入 cookie（不經 debounce）。

## 10. RWD

資訊欄依**圖表區實際寬度**（容器查詢 `container: chart`）切換，側欄開關會一併影響；版面其他部分依視窗寬度：

| 圖表區寬度 | 資訊欄 |
|---|---|
| ≥ 1100px | 書籤｜學校＋狀態｜學群｜系所｜名額｜連結（720px） |
| 860～1099px | 收起學群（540px） |
| 640～859px | 書籤｜系所＋學校簡稱・狀態｜連結圖示（290px） |
| 濃縮模式 | 簡稱＋狀態，書籤與連結圖示在右（桌機 172px、手機 160px 直排） |

| 視窗寬度 | 其他 |
|---|---|
| ≥ 1024px | 側欄在版面內，可開合 |
| < 1024px | 側欄為覆蓋式抽屜，可從左緣滑出 |
| < 640px | 頂列兩行：側欄、濃縮、今天、週／月、更多；第二行搜尋。報名費、行事曆、設定、主題收在「更多」選單。未手動設定時預設濃縮模式。列高 60px，詳情為底部抽屜 |

- 支援 iPhone 瀏海安全區（`env(safe-area-inset-*)`）。
- 驗收：320、375、844×390（手機橫放）、768、1024（含側欄）、1280、1600 皆無橫向溢出、狀態文字不截斷；1024 開側欄時時間軸至少 400px。

## 11. 頁面組成

```
Topbar: [側欄] 特殊選才時程 [搜尋] ...... [濃縮] [今天] [週|月] [行事曆] [主題] [設定]
Main:   Sidebar「篩選」（可收合，底部「加入觀察清單」） | Gantt
```

- 資訊欄（桌機）：書籤（觀察清單）｜學校＋接下來的事｜學群（完整名稱）｜系所｜名額｜連結。
- 簡稱由 `buildAbbrs(programs)` 對全體資料一次計算（`store.abbrs`），規則見 PRD F1-2；括號部分不拆行，簡稱最多兩行。
- 同步時 `dropDuplicateRows` 會合併 15 欄全相同的列並記入警告。
- 濃縮模式（cookie `k:1`）：資訊欄寬 172px（手機 150px），每列為「簡稱（`src/lib/abbr.ts`）＋連結圖示」與下一行即時狀態，狀態可換行。
- 設定視窗：圖例、近 7 天資料異動、換裝置（匯出／匯入）、清除設定、資料來源與更新時間。
- 不放頁尾、圖例列、排序選單；排序固定為「最近要發生的事」。

### 11.1 觀察清單與預覽

```ts
filtered = applyFilters(programs, filters, query)
watched  = sortByUrgency(search(watchlist.map(byId), query))      // 正常顯示
preview  = (hasAnyFilter || query)
         ? sortByUrgency(filtered.filter(p => !watchSet.has(p.id)))   // 半透明
         : []
rows     = [...watched, 分隔列「未加入 N」, ...preview]
```

- 都沒有時顯示「尚未加入任何系所」。
- 預覽列 `.g-row.preview`：資訊欄文字與時間軸標記 `opacity: .4`，書籤按鈕維持不透明以便加入；hover 時 `.75`。
- `addToWatch(filtered ids)` / `removeFromWatch(filtered ids)`：側欄底部兩個按鈕；加入超過 400 時只加到上限並提示。
- `toggleWatch(id)`：每列書籤按鈕與詳情按鈕。
- 篩選順序：區域別、立別、學校、學群、系所、計畫類別。系所維度以 `deptGroup` 比對，所有資安外加合為一個選項。

### 11.1-1 待辦與備審連結（`components/TodoCells.tsx`、`lib/todo.ts`）

- 資訊欄最右側：待辦（側欄收合且頂列待辦按鈕開啟時顯示）、備審連結（一直顯示）。只有觀察清單內的系所有內容，預覽列留空。
- 待辦步驟：未開始 → 報名 → 繳費 → 備審完成 → 上傳資料；若在報名開始前就完成備審，順序改為備審完成 → 報名 → 繳費 → 上傳資料（進度加 10 存，例如 11..15）。選單每次選完即關閉；往前一次只能一格，往回可一次跳多格（`canMoveTo`）；報名開始前只能點到備審完成；報名日期為暫定時不受此限制，截止後也不自動完成。
- 依日期自動變化（`todoView`）：
  - 報名截止前三天內仍未完成：紅色。
  - 報名截止後：四格自動完成，顯示「月/日複試名單」；沒有複試名單但要面試的顯示「月/日面試」；不面試的顯示「月/日放榜」。
  - 複試名單公布日（或不分階段者的放榜日）起：綠色「複試名單公布」（「放榜」），選單可選「通過」（顯示進入複試／錄取，存為進度 5）或「刪除」（移出觀察清單，記入 cookie `v:` 的未進入複試清單；報名費計算仍列入，只算第一階段，可在計算機內移除；再加回觀察清單則取消此標記）。
- 複試名單公布日來自簡章（`data/brochure-exam.json` 的 `schedule.stage1` 或各系 `stage1`）：優先用初試合格／面試名單公告日；不篩選的學校用簡章寫明的面試順序、面試通知或准考證公布日；簡章只寫「面試前 N 天公告」的，依面試日往前推算。不面試或簡章沒寫任何日期的記為 `none`，報名截止後顯示面試日。
- 待辦進度格式為 `q:<id>-<1..5 或 11..15>,...`，待辦欄開關為 `u:0`。完整設定與備審連結保存在 localStorage `sag_settings_v1`，每系最多 5 個（`{id: string[]}`，舊版單一字串自動轉成陣列），只接受 http(s) 且網域含「.」、不含空白，沒寫協定時補 https。一個連結時點圖示直接開啟，多個時顯示數量並列出選單。校系 ID 更新時會一起遷移。
- 版面：資訊欄寬 = 原寬 + 額外欄寬（`--extra-w`）；待辦欄開啟時，container query 提早一級切到較窄版型（≤1279 去學群欄，≤1099 平板版型）。手機待辦欄只顯示進度條，備審欄只顯示一個按鈕。

### 11.2 側欄開合

- 桌機（≥ 1024px）：側欄在版面內，點頂列按鈕開合，狀態存 cookie `b`。
- 窄螢幕：側欄為覆蓋式抽屜並有遮罩，預設收合；`touchstart` 位於左緣 28px 內且往右滑 ≥ 60px 開啟，在側欄上往左滑 ≥ 60px 關閉；垂直位移大於水平 0.6 倍時視為捲動不處理。

## 11.3 報名費計算機

- 資料：`public/data/fees.json` → `FeesFile { updatedAt, schools: Record<學校, SchoolFee> }`，欄位見 `src/lib/fees.ts`。由 `scripts/merge-fees.py` 從查證結果（每校含 source 與原文 quote）產生，每日同步不覆蓋。
- 2026-10-05 查證：63 校中 53 校已有 116 學年度金額，10 校簡章未公告（記錄往年金額 `prevFee`，只作為輸入框提示，不計入）。
- 金額優先順序：使用者自填（完整設定中的 `feeOverrides`，舊版 `sag_fee_override` 自動遷移）＞ `deptFees` ＞ `planFees` ＞ 同校第二系起 `additionalFee` ＞ `fee`。
- 優待：`lowRate` / `midLowRate` 為依簡章原文換算的應繳比例（免繳 0、減免 60% 為 0.4、「退還 540 元」等依金額換算）。簡章未寫或前後矛盾（如東華中低收入戶）留空，前端以低收 0、中低收 0.4 估算並標「估」。`discountLimit` 之後的系不套優待。
- 同校多系：依觀察清單加入順序，同校第 n 系套 `additionalFee`；超過 `maxDepts` 的系劃線並不計入合計（另計「超過限報」數）。
- 不採用推論值：簡章沒有寫明的計畫別費用（例：宜蘭、臺南願景計畫）一律刪除。
- 身分存 cookie `i:l|m`（一般不寫）。

## 12. 錯誤處理

| 情境 | 處理 |
|---|---|
| `programs.json` 載入失敗 | 全頁錯誤狀態 + 重試按鈕 |
| cookie 被停用 | 透過 localStorage 保存完整設定；兩者皆無法保存時顯示備份提示 |
| cookie 內容損毀 | 忽略並重設，console.warn |
| GIS 載入失敗（被擋廣告外掛擋掉等） | 隱藏同步按鈕的 OAuth 選項，保留 .ics |
| 使用者拒絕授權 / popup 被擋 | toast 說明並提供 .ics |
| token 過期（401） | 自動重新 `requestAccessToken` 一次 |
| 部分事件失敗 | 結果中列出失敗系所，可重試 |

## 13. 測試

**單元（Vitest）**
- `parseDateField`：本 SPEC §4.3 所有實測格式各一案例；`2026/9/11  ★`、`2026/11/11 ~ 2026/11/20 ★`、`未公告`、`已公告`、`116未招生`、`2026/02/30`、反向區間。
- 連結解析：單行、多行、無 URL。
- ID：穩定性（同輸入同輸出）、重複列尾碼、碰撞偵測。
- `deptDisplayName`、學群分割。
- 篩選：同維度 OR / 跨維度 AND / 空維度 / 多值學群。
- 狀態徽章：每個分支邊界日（當天、前一天、後一天）。
- cookie 序列化往返、未知 token 丟棄、alias 遷移、長度上限。
- `toEvents`：end exclusive、暫定標題、無日期階段略過。
- `.ics`：跳脫與折行。

**整合**
- 以 `tests/fixtures/sheet.csv`（2026-10-04 快照）跑完整 sync，快照比對 JSON。

**E2E（Playwright）**
- 375 / 768 / 1280 寬度截圖；五種主題各一（system 以 `colorScheme` 模擬淺/深）。
- 主題對比度：以 axe-core 對每個主題跑一次 color-contrast 規則。
- 勾選篩選 → 重整頁面 → 篩選保留。
- 今天線位置（以 `page.clock` 固定日期）。
- Google 日曆以 route mock Calendar API 驗證 insert / patch / delete 次數；重複同步第二次應為 0 新增。

## 14. 部署前檢查清單

- [x] GitHub 帳號方案支援 private repo Pages（已確認：GitHub Education）
- [ ] repo 設為 private；了解 Pages 網址仍為公開
- [ ] Settings → Pages → Source 設為 GitHub Actions
- [ ] Actions variables：`SHEET_ID`、`SHEET_GID`；secret（或 variable）：`VITE_GOOGLE_CLIENT_ID`
- [ ] `vite.config.ts` 的 `base` 設為 `/<repo-name>/`
- [ ] Google Cloud OAuth：JavaScript 來源加入 Pages 網域；測試使用者名單
- [ ] 試算表共用設定維持「知道連結者可檢視」
- [ ] 手動觸發一次 `workflow_dispatch` 確認同步與部署
