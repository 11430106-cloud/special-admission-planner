# 修復與驗證紀錄

日期：2026-12-05，Asia/Taipei。修復目標為 `11430106-cloud/special-admission-planner`。

本輪以0bd807f及四個既有修改檔為起點。最終程式版本、資料與產物雜湊記錄在 `verification/20261205-execution/manifest.json`；逐案輸出在 unit-results.json、browser-results.json。原版專案保護基線為d2bef493，工作樹核對結果見manifest。

## 已完成的程式工作

| 工作包 | 結果與驗證入口 |
| --- | --- |
| W00 | 保存原diff與文件副本，核對兩個repo；基線145測試及build通過 |
| W01 | 將配額、衝突、未來版、alias、cookie及Google缺陷改成正確行為回歸 |
| W02 | V3白名單profile、單一權威key、寫入後提交、Web Locks、revision、pending備份、恢復鎖 |
| W03 | V2/V1/精簡網址遷移、未知資料保留、合併超限停止、預覽、原bytes匯出、reset防復活、cookie最小化 |
| W04 | 各欄位dirty guard、共用改名與清理、舊入口導流、項目定位與回程、顯示後才記每日seen |
| W05 | 要求型別、loader、validator、三校partial資料與來源覆核紀錄 |
| W06 | 穩定模板、要求快照及異動、conditional、必繳摘要、官方／個人日期、七曆日任務 |
| W07 | 2–3校比較、首次預選及清空記憶、完整費用狀態、觀察名單交集 |
| W08 | 日曆欄位比較、重複清理確認、列表分頁、single-flight、ICS逃逸與獨立parser回讀 |
| W09 | 更新依賴、CSP meta、共用HTTPS政策、外部主題bootstrap、Actions固定SHA及權限分離 |
| W10 | 自動回歸與正式build瀏覽器測試，包含四個寬度、五個主題 |
| W11 | 跨校／多出口／並行與來源對照的第二方法；新增修正見下表 |
| W12 | 正常及唯讀恢復build；回滾、CI與正式站結果寫入release-results.json |
| W13 | README、來源紀錄、逐案證據、剩餘風險及接手位置更新 |

資料契約採V3外層；內部applications保留原型的「年度校系key→items」結構，另存programSnapshots。每個item已補齊分類、要求引用、快照、條件、時間，保留原id。此安排讓原資料可直接遷移，同時維持資料共用及校別進度獨立。

## 已知問題逐項對照

| ID | 修正 | 主要證據 |
| --- | --- | --- |
| BUG-01 | 匯入先驗證及提交，quota失敗保留原值 | store四時點測試、E06 |
| BUG-02 | 所有實際UI寫入用共同鎖與revision，啟動遷移亦加鎖 | stale import/reset測試、E05、E12 |
| BUG-03 | application、比較與所有舊集合一起alias遷移 | V2 alias資料回歸 |
| BUG-04 | unknown進待對應集合，衝突／超限留原raw | unknown往返、十連結及分散集合超限測試 |
| BUG-05 | 重要操作保存成功才提交；pending及草稿可下載 | quota多入口測試、E06、E15 |
| BUG-06 | 未來／損壞格式鎖住一般寫入，原bytes可下載 | future多入口、NEW-001 |
| BUG-07 | 新增／切換／選共用／返回／關閉共用dirty guard | E02、E09 |
| BUG-08 | 共用與校別名稱分開；明確解除引用及刪除 | E09跨校改名、取消及確認清理 |
| BUG-09 | 比較重用完整觀察＋dropped費用；顯示限報、估算、自填、第二階段 | fees測試、E04 |
| BUG-10 | 保存回程、scroll、item、focus | E10第十項、E08鍵盤關閉 |
| BUG-11 | 共同啟動結尾、延後提醒、實際顯示後寫seen | T17回歸 |
| SEC-01 | schema白名單、byte／深度／集合上限、日期／ID／外鍵 | profile與preparation負面測試 |
| SEC-02 | cookie只留theme/scale/sidebar/compact | 冷啟動cookie與私人欄位回歸 |
| SEC-03 | Vite/Vitest/mocker/Undici更新 | clean-install、dependency-tree、兩類audit |
| SEC-04 | CSP限制腳本及連線，外部化主題script，內嵌時停止啟動私人介面 | E16腳本限制、E23內嵌保護；HTTP headers另列平台限制 |
| SEC-05 | 新資料HTTPS無userinfo；舊HTTP保留待修，各入口不直接開啟 | URL測試、unknown往返、E11 |
| SEC-06 | build只讀，deploy才有Pages/OIDC，引用官方固定SHA | workflow、實際Actions run結果 |
| CAL-01 | 提醒、顏色與透明度加入比對 | 只改提醒後重跑零更新mock |
| CAL-02 | 同key多事件、固定canonical、刪除前確認 | 重複及非本站事件mock |
| CAL-03 | 讀完列表分頁；查找錯誤向上回報 | 第二頁／403／429／500 mock |
| CAL-04 | service共用Promise、進度及結果 | deferred single-flight mock |
| CAL-05 | CR/LF逃逸、UID編碼、輸出界線 | 中文折行、控制字元、ICAL parser回讀 |

## 第二方法找到並修正的項目

| ID | 情境 | 結果 |
| --- | --- | --- |
| NEW-001 | 使用中另一頁把profile換成未知版本，revision碰巧相同 | 每次提交重新驗證權威profile；原raw保持不變 |
| NEW-002 | 官方系公告已改期，但既有簡章覆寫仍是舊日期 | 清大物理光電組更新12/5；新增系所來源覆寫及sync重建回歸 |
| NEW-003 | 長表單保存錯誤出現在上方，按保存後看不到訊息 | 訊息移至表單保存操作旁，五主題截圖確認 |

比較勾選及手機設定測試曾因定位到背景控制項而失敗，已改以dialog範圍及手機更多選單執行；這些記錄列為測試修正。

## 實際驗證

程式版本為 ea8a18d267e1fabe624e57c304e970bbbee44170；正式站驗證部署為 d0202c01becee20f56eaf7a20bbcadfaaed337c4。本機206項自動測試、28個瀏覽器案例、V2/V3兩種唯讀回滾與正式站3項操作案例全部通過。正式站3個程式資產的SHA-256及4份JSON均與候選版本一致。跨origin iframe只顯示開啟連結，互動介面未啟動。完整及正式依賴掃描均為0個已知漏洞。

正式main部署Actions成功；正常測試分支build成功且不發布，刻意失敗分支build失敗且deploy跳過。版本與逐項結果分別存於manifest、production-ci、ci-gates與release-results。原始甘特圖儲存庫維持d2bef493fd13e7e665806f8f2d8ebaf98bfa9b2d且工作目錄乾淨。

- unit-results.json：每個測試的名稱、狀態、耗時與錯誤輸出。
- browser-results.json：正式build在Chromium執行的操作結果，失敗trace保存於本機test-results。
- viewport/modal/theme PNG：360、390、768、1280px及五種主題。
- recovery-result.json：唯讀恢復產物讀取舊資料、禁止編輯、原bytes下載及不寫V3。
- large-profile.json：500資料、100校、10,000項，約3.88MB的合成profile驗證耗時。
- audit-full.json、audit-production.json、dependency-tree.txt、build.log、clean-install.log。
- manifest.json、release-results.json：程式、資料、lock、JS/CSS識別及線上／CI比對。

## 未測與持續風險

| 項目 | 狀態與影響 |
| --- | --- |
| 真實Google OAuth、實際帳戶寫入／刪除 | Google功能維持未啟用。mock已測；真實授權、scope及帳戶權限待專用測試日曆驗收 |
| HTTP frame-ancestors／X-Frame-Options | GitHub Pages站點層設定仍受限；CSP meta無法提供嵌入限制，應用已禁止內嵌互動及載入私人介面；HTTP層仍缺嵌入限制，詳見[MDN frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) |
| Firefox、Safari、實體iOS／Android、讀屏 | 此輪使用Windows Chromium；其他引擎及輔助科技尚未實機驗收 |
| 沒有Web Locks的瀏覽器 | 使用revision檢查，採單一分頁編輯；多頁原子性未提供 |
| 校方要求覆蓋 | 三筆partial，未核對欄位維持pending；其他校系可自訂資料 |
| GitHub帳號MFA、branch rules、environment reviewers | 本輪未變更帳號管理設定，這些設定未納入實測 |
| 舊版分頁仍執行舊程式 | 新版偵測舊key內容異動並提供raw下載，提醒重載；舊程式本身仍可寫舊key |

## 接手位置

保存：src/state/profile.ts、store.ts。要求：src/preparation/types.ts、requirements.ts。派生任務：model.ts。介面：Planner.tsx。驗收：tests與e2e。正式站與CI結果以release-results.json的實際提交及hash為準。
