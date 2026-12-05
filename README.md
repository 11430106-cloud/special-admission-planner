# 特殊選才申請規劃助手

網站：https://11430106-cloud.github.io/special-admission-planner/

以甘特圖整理報名、考試、放榜，加入各校材料、共用雲端連結、近期待辦與二至三校比較。私人紀錄保存在瀏覽器，從「設定」匯出 JSON 換裝置。

## 開發與驗證

```sh
npm ci
npm run dev
npm run validate:requirements
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

預設子路徑 `/special-admission-planner/`。建置可設定 `BASE_PATH` 與 `SITE_URL`。

## 資料維護

- `public/data/programs.json`：招生時程；`npm run sync` 手動更新。
- `data/brochure-exam.json`：簡章及系所更正日期；單一系所可另填 `source`、`checkedAt`。
- `public/data/fees.json`：人工核對的費用資料。
- `public/data/requirements.json`：人工核對的材料要求、來源與期限。修改後執行 `npm run validate:requirements`。
- 三校要求目前採部分覆核：臺大資安組、清大物理光電組、陽明交大資工。各欄位顯示自己的核對狀態。

新版排程維持停用。Actions 在 PR／修復分支執行建置驗證，main 通過後發布。

## 私人資料

主資料使用 `sap_profile_v3_116`。啟動會遷移本站 V2／V1，保存成功後才更新畫面。找不到的舊校系保留在待對應紀錄。材料連結由使用者自行設定雲端權限。

「分享網站」複製首頁；「匯出私人備份」包含選校、材料、網址及進度。保存失敗可下載待保存備份；表單也可下載草稿，從設定匯回編輯。

## 發布與回復

`.github/workflows/sync-and-deploy.yml` 將 build 與 deploy 權限分開。main 的 workflow_dispatch 可選 `read_only=true`，發布可匯出原始資料的唯讀恢復版。

本機演練：

```sh
npm run build:recovery
npx tsx scripts/verify-recovery.ts
npm run build
```

Google 一鍵同步目前未啟用，保留 ICS 下載。Google API 修復以 mock 驗證；若啟用 OAuth，需同步設定精確的 CSP 來源。

## 專案文件

- [實作及驗證報告](docs/IMPLEMENTATION_REPORT.md)
- [詳細執行計畫](docs/修復補完與多輪驗證執行計畫_20261205.md)
- [三校要求覆核紀錄](docs/requirements-review-116.md)
- [驗證證據](docs/verification/20261205-execution/)

原始甘特圖來自 [masonzeng702550/special-admission-gantt](https://github.com/masonzeng702550/special-admission-gantt)，保留作者與 Git 歷史。原競賽儲存庫及網址獨立維持。
