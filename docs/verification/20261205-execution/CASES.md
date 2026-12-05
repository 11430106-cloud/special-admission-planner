# 逐案驗收索引

程式與產物版本見 manifest.json；實際輸出見 unit-results.json、browser-results.json 與 release-results.json。

| 案例 | 實際驗證入口 | 結果 |
| --- | --- | --- |
| T01 | store四時點與quota | PASS |
| T02 | store換裝置往返、E01 | PASS |
| T03 | stale完整匯入、E05 | PASS |
| T04 | E12同revision並行 | PASS |
| T05 | stale reset/legacy import、withProfileLock | PASS |
| T06 | V2 alias材料與比較遷移 | PASS |
| T07 | unknown往返與待對應 | PASS |
| T08 | 十連結與分散集合超限 | PASS |
| T09 | quota選校/todo/費用、E06 | PASS |
| T10 | JSON/pending/草稿備份、E15 | PASS |
| T11 | future/corrupt多入口、NEW-001 | PASS |
| T12 | E02/E09/E17四欄位guard | PASS |
| T13 | E09兩校共用改名 | PASS |
| T14 | E09取消／確認解除引用 | PASS |
| T15 | fees單元、E22比較費用 | PASS |
| T16 | E10第十項定位、E08鍵盤 | PASS |
| T17 | T17延後seen、V2/V3共同hydrate | PASS |
| T18 | profile/preparation負面schema | PASS |
| T19 | 冷啟動cookie白名單 | PASS |
| T20 | clean-install及兩類audit | PASS |
| T21 | E16 CSP；HTTP headers另記平台限制 | FAIL |
| T22 | 正式站iframe／headers平台檢查 | FAIL |
| T23 | URL單元、legacy HTTP回存、E11 | PASS |
| T24 | 分離權限workflow及Actions結果 | NOT_RUN |
| T25 | calendar只改提醒mock | PASS |
| T26 | calendar重複清理確認mock | PASS |
| T27 | calendar第二頁與403/429/500 mock | PASS |
| T28 | calendar-flight deferred mock | PASS |
| T29 | ICS逃逸、非法日期與ICAL parser | PASS |
| T30 | 原有回歸＋E18 | PASS |
| T31 | T31/S01原站哨兵 | PASS |
| T32 | E01私人備份及乾淨分享 | PASS |
| S01 | T31/S01哨兵 | PASS |
| S02 | S02/S03日曆與部分集合 | PASS |
| S03 | transfer編碼往返、S02/S03清ID | PASS |
| S04 | E19取消hash及legacy匯入 | PASS |
| S05 | S05保留未觀察材料 | PASS |
| S06 | E01完整備份深度往返 | PASS |
| S07 | profile/preparation非法資料回歸 | PASS |
| S08 | S08損壞／future及背景保存 | PASS |
| S09 | quota單元、E06 | PASS |
| S10 | S10舊debounce與新材料 | PASS |
| S11 | E05/E12 | PASS |
| S12 | profile錯年度驗證 | PASS |
| S13 | alias/unknown/碰撞回歸 | PASS |
| S14 | 十連結停止、100項上限 | PASS |
| S15 | record/id/year/compare負面回歸 | PASS |
| M01 | E03及模板穩定單元 | PASS |
| M02 | E09跨校狀態及共用網址 | PASS |
| M03 | E09連結更新與原狀態保持 | PASS |
| M04 | E09取消及確認刪除共用 | PASS |
| M05 | M05補回與分母單元 | PASS |
| M06 | 移出重加保留材料單元 | PASS |
| M07 | M07初始快照 | PASS |
| M08 | E20真實UI要求更新 | PASS |
| M09 | checkedAt變更單元 | PASS |
| M10 | E07及要求validator | PASS |
| M11 | M11缺項／取消單元 | PASS |
| M12 | completion必繳／conditional單元 | PASS |
| M13 | M13條件轉必繳 | PASS |
| M14 | M14零分母 | PASS |
| M15 | 公開來源數量驗證 | PASS |
| D01 | taskRows固定日期fixture | PASS |
| D02 | D02日期-only與午夜 | PASS |
| D03 | D03個人日較早 | PASS |
| D04 | D04官方日較早與時分 | PASS |
| D05 | 穩定日期排序、完整校系顯示 | CODE_REVIEW |
| D06 | E21時鐘跨11:00 | PASS |
| D07 | 閏日／日期單元 | PASS |
| D08 | 原todo步驟單元 | PASS |
| D09 | 原todo截止模式與獨立材料 | PASS |
| D10 | E18搜尋不隱藏watched | PASS |
| D11 | dropped原費用測試 | PASS |
| D12 | fees單元與E22 | PASS |
| P01 | E01分享網址無hash | PASS |
| P02 | E11純文字與URL | PASS |
| P03 | E11材料主機零請求 | PASS |
| P04 | build/SEO與正式產物檢查 | PASS |
| P05 | P05日曆ID名稱及description | PASS |
| P06 | P06 ICS UID穩定 | PASS |
| P07 | E18未啟用、calendar API錯誤mock | PASS |
| P08 | sync-isolation實際腳本fixture | PASS |
| P09 | 公開產物及fixture檢閱 | CODE_REVIEW |
