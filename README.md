# 特殊選才申請規劃助手（開發原型）

在獨立副本延伸材料、近期待辦與比較。完整完成度及已知缺口請讀 [實作報告](docs/IMPLEMENTATION_REPORT.md)。

啟動：npm ci，npm run dev。建置：npm test，npm run build。預設路徑 /special-admission-planner/。部署至獨立 GitHub Pages。

私人資料在瀏覽器，以設定中的JSON備份換裝置。原始專案與作者歷史保留於Git。

原型網址：https://11430106-cloud.github.io/special-admission-planner/

# 116 特殊選才時程甘特圖

把 116 學年度大學特殊選才、願景計畫、資安外加的招生時程畫成甘特圖，依今天日期自動定位，可篩選、關注、同步到 Google 日曆。

- 需求：[docs/PRD.md](docs/PRD.md)
- 規格：[docs/SPEC.md](docs/SPEC.md)

## 資料來源

| 來源 | 用途 |
|---|---|
| [整理試算表](https://docs.google.com/spreadsheets/d/1PXb2RoX7flnx85wMASmkSIuaDM67hLGgQRcNvSv98W4/edit?gid=118750433#gid=118750433) | 主要資料：系所、學群、名額、四個階段日期 |
| [教育部大學辦理特殊選才招生網站](https://srecruit.moe.edu.tw/) | 參考：補報名系統、學系網址等連結與聯絡人，交叉比對日期 |

GitHub Actions 每天台北時間 03:07 抓取兩個來源，保存最近核對時間並重新部署。招生資料有異動時才更新校系資料與異動時間。

## 開發

```bash
npm install
```

```bash
npm run sync
```

```bash
npm run dev
```

```bash
npm test
```

## 部署設定

1. Settings → Pages → Source 選 **GitHub Actions**。
2. Settings → Secrets and variables → Actions → Variables（皆為選填）：
   - `SHEET_ID`、`SHEET_GID`：換試算表時使用。
   - `VITE_GOOGLE_CLIENT_ID`：啟用「一鍵同步 Google 日曆」。未設定時只提供 .ics 下載與單筆加入連結。
3. Actions → sync-and-deploy → Run workflow 可手動立即同步。

### 啟用 Google 日曆一鍵同步

1. 到 [Google Cloud Console](https://console.cloud.google.com/) 建立專案，啟用 **Google Calendar API**。
2. OAuth 同意畫面：外部、測試模式；範圍加入 `calendar.app.created` 與 `calendar.calendarlist.readonly`；把要使用的人加入測試使用者。
3. 憑證 → 建立 OAuth 用戶端 ID → 網頁應用程式；「已授權的 JavaScript 來源」填 `https://masonzeng702550.github.io`。
4. 把用戶端 ID 填入 repo 變數 `VITE_GOOGLE_CLIENT_ID`，重新執行 workflow。

## SEO

- 首頁有完整標題、描述、Open Graph／Twitter 分享預覽（`public/og.png`）與 JSON-LD 結構化資料。
- 建置時 `scripts/seo.ts` 依 `programs.json` 產生純 HTML 的「全部校系時程一覽」（`list.html`）、63 個學校頁（`schools/*.html`）與 `sitemap.xml`，資料每日更新時一併重建。
- 網站在子路徑下，搜尋引擎不會讀到子路徑的 `robots.txt`；請到 Google Search Console 新增資源並提交 `https://masonzeng702550.github.io/special-admission-gantt/sitemap.xml`。

## 更新報名費

報名費來自各校 116 學年度簡章，存在 `public/data/fees.json`，每日同步不會覆蓋。簡章新公告後，把查證結果（每校含 `source` 與原文 `quote`）整理成 JSON，再執行：

```bash
python3 scripts/merge-fees.py 查證結果.json
```

## 注意

- Repo 為私人，GitHub Pages 網站公開。個人設定保存在各自瀏覽器的 localStorage，並保留精簡 cookie 作為相容備份。設定連結包含觀察清單、待辦進度、備審連結與自訂報名費，可用於換裝置。
- 日期以各校招生簡章為準。
