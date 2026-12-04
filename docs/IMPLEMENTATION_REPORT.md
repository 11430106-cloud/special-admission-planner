# 整合版實作進度

日期 2026-12-04。狀態為可操作原型，尚未達交接規劃的完整首版驗收。

## 已實作

獨立 special-admission-planner 副本，分支 feat/preparation-and-comparison，無 remote，保留原歷史。原 repo 來源未修改。
材料與各校獨立進度、共用 HTTPS 連結、個人日期與備註、五組近期待辦、至多三校的日期名額費用來源比較、JSON私人備份及還原、乾淨網站分享。
新版 storage/cookie namespace、未知 profile 恢復鎖與原值備份、提交 revision 檢查、材料保存失敗保留草稿、新日曆名稱/description/事件標記、ICS UID 隔離。

## 實際驗證

npm test 10個檔案143項通過。npm run build 通過 TypeScript、Vite及SEO生成。
Chrome http://127.0.0.1:5174/special-admission-planner/ 實測加入臺北大學歷史系、新增合成作品集網址、設定12/06日期、七天任務分組、重載還原通過。
尚未實測手機各寬度、Google OAuth、外部ICS用戶端、JSON瀏覽器完整往返與雙分頁競爭。

## 修復記錄

比較頁未知費用不可傳null至數字格式函式，已改待確認。
新profile保存失敗需設cookieWarning，已修正。
日期驗證需捕捉非法日期toISOString錯誤，已修正。
比較清空選擇不得自動回選前兩校，已修正。
共用材料編輯加入連結更新及跨校影響確認。
原store回歸測試改用新版namespace；cookie-only個案按新完整保存策略期待警告；舊格式遷移fixture先移除權威V2profile再測。

## 與完整規劃的缺口

1. 尚無requirements schema/loader/驗證器、三個真實校系官方要求覆核、官方模板、conditional、來源快照異動及完成摘要。介面全部明確列待核對，不製造真實招生規定。
2. Profile目前採簡化V2加新版V1相容保存，未達單一key完整coordinator，尚無Web Locks。revision可發現一般舊分頁，無法保證同時寫入交易。
3. 材料模型尚缺分類、官方要求引用及完整alias碰撞/legacyUnresolved遷移。原applyPersonalData仍可能過濾失配舊ID，使用前請保留匯入原檔。
4. 舊版import仍沿用確認提示，未完成詳細匯入預覽；cookie仍含完整舊設定，未縮成介面白名單。新版JSON還原會清calendarId。
5. 面板回程、指定項目焦點、材料獨立管理/刪除引用、原PortfolioCell完整導流尚待完成。
6. 正式SITE_URL暫為localhost，須統一首頁及SEO建置設定後才能發布。新版定時同步停用，未連接新repo，沒有部署。
7. npm ci報告既有依賴4個弱點（2 moderate、2 high），尚未完成audit與修補驗證。

## 接續順序

先依原規劃第14節完成單一保存、嚴格匯入預覽和失配資料保留，再做第8至11節官方要求資料與版本追蹤。接著覆核真實三校、手機與完整回歸。完成後提供新owner/repo與SITE_URL才能發布。目前不可稱全部規劃已完成。
