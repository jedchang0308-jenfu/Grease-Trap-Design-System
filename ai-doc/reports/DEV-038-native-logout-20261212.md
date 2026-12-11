# DEV-038 原生登出 403 相容修正

正式發布已完成；最終 serving、正式 /cases/new 範圍更正、隔離真案件與封存索引／雜湊，集中於[既有 DEV-038 交接報告](DEV-038-shared-sso-20261211.md#production-logout-20261212)。以下保留修正與發布前驗證歷程。

修正前正式版本 grease-trap-prod-00002-5v6（e3ea4fd，image sha256:076dbbd9…）的頁面送 no-referrer，但 POST 要求 Origin 精確等於 App origin。2026-12-12 Edge 原生表單首敗為403，原session仍200；未清cookie或登出其他站。

隔離環境沿相同現役來源、真實UI表單與PostgreSQL重現：瀏覽器自動送 Origin: null，登出403，兩個同人的session皆200。只重用已合併342d2ae的 same-origin header 後，原生表單自動送正確Origin、登出303、本session401、另一session200，原案書籤正常登入後回同案且API200。跨來源原生表單仍403，session保持；沒有手送Origin或弱化guard。

此維護分支從正式來源e3ea4fd建立。runtime只差一行header；不帶主線本機登入、匯入、session schema003／004或inspect變更，無migration。測試broker改用每次唯一的合成code，加入真瀏覽器原生登出／單一session／書籤及跨來源拒絕。既有完整session與UI四項、lint、typecheck及格式／diff檢查通過；初期測試漏import與外部表單charset兩個前置失敗保留，不認列產品失敗。

現役映像內dist-server/main.js與此e3來源的修正前重建位元組完全相同，SHA256 ed3f9d58b404762f58e99e038cc0736a4e29827460d95b4a0dc1f690e85e6199。修正產物須核對僅替換這一個policy literal，映像沿現役immutable base保留Node／依賴／前端／DB檔。依既有candidate CI、官方來源與Docker／Cloud Run發布方式交付，不將未發布主線runtime夾帶上線。

原始收據保留於主驗收工作樹60ca的tmp/dev038-native-logout-red2.json、dev038-native-logout-green2.json、dev038-native-logout-full.json與dev038-serving-build-bytecheck.json；正式first-failure由Platform的formal-owner-readbacks保留。正式重驗須等前提更新後重載現有Edge頁面，再按正常單站登出、同案書籤與SSO返回原案，保留Portal與其他站登入。

維護head第一次workflow_dispatch 48834037243在既有platform-cases.pg.test.ts格式未通過（lint與typecheck成功），只沿相同Prettier整理該測試檔再跑原CI，不改gate或runtime。此失敗與正式／隔離產品首敗分列保留。
