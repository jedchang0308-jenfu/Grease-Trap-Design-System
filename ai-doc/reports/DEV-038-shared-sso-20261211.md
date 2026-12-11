# DEV-038 共用 SSO 消費端驗收

## 版本與本輪結果

2026-12-11 現役 Cloud Run 為 grease-trap-prod-00002-5v6，流量 100%，映像摘要為 sha256:076dbbd9c247ff5e9d0ed2147e82f9a42c1f461b17e9440895aebf6323c13ca7。既有發布紀錄綁定來源 e3ea4fd5ed84f9a6d15ecf49be4f123ce04228b0。本次從該 Git 來源解出隔離 App，沿原 migration 001、002 建置並驗證。

工作樹為 C:/Users/user/.codex/worktrees/60ca/Grease-Trap-Design-System，分支 codex/dev038-shared-target-sso，基底 a0b37044ee32d2ee41160e4c88cdbc4fce16f1d9。GitHub 分支與 ruleset API 對 codex/firebase-refactor 回傳 protected=false、規則空陣列。

現役來源的既有 HTTP 案例通過 callback 綁定、共享案件、撤權與另一 session 保留兩項。補充無視窗瀏覽器案例沿同一筆隔離案件，取得 session／案件清單／明細 200，書籤登入回原案件成功，失效 alice 未取得新 App session，session／清單／明細均 401。建立 session 量得資格讀取 1 次、Principal 狀態讀取 1 次。後續讀取有 40 次 App 本地 SQL，未觀察到上游 SQL／HTTP。

書籤點登入至案件頁可用兩次觀測為 4172、2747 ms，僅涵蓋合成 broker 與 App。後一輪也實際呼叫並通過 scripts/dev038-browser-readback.mjs 的 verifyGreaseBookmark。兩輪的快取條件未固定，沒有 Portal 點入或真人 Google 往返的完整配對分母，尚無改前後速度結論。

第一個補充案例因測試誤用資料表 created_by 欄位失敗，已改讀既存 JSON title 定位原案件。第二次用 Playwright APIRequestContext 讀 loopback Secure cookie 得 401，改為原頁面 fetch 後通過。產品來源未修改。

## 交接給整合協調者

現役來源建置目錄為上述工作樹的 tmp/dev038-prod-src。先設定 DEV038_PORTAL_ORIGIN、DEV038_METADATA_ORIGIN、DEV038_IDENTITY_ISSUER，再執行以下命令。

```powershell
node tmp/dev038-prod-src/paired-server.mjs
```

App 固定 http://127.0.0.1:14870，client 為 grease-trap，callback 為 http://127.0.0.1:14870/api/auth/jenfu-sso/callback。DEV038_METADATA_ORIGIN 指向整合協調者的隔離 service identity provider。它須提供 /computeMetadata/v1/instance/service-accounts/default/identity、Metadata-Flavor 回應與測試服務身分。只在此測試 wrapper 將 metadata 目的地轉向 loopback，正常 exchangeCode 仍送原生表單至 Portal /api/sso/token 並驗 v5 handoff。

預設沿本輪隔離庫 127.0.0.1:58386/grease_session_test_dev038，以 dev038_case_reader 加入既有 runtime role。隨機密碼僅從 tmp/dev038-case-runtime.private 讀入記憶體。資料庫目錄 tmp/dev038-pg，為本任務所有。fixture 在 tmp/dev038-case.json，本輪案件 0f53e2f3-755e-42f0-88b9-71882794632b、有效 Principal／Employee bob、assignmentVersion 4、authEpoch 1，alice 已撤權。若中央使用自己的同庫資料與正式型 reader，可透過 DEV038_DATABASE_URL 綁定中央隔離庫，並採中央 Principal／Employee／版本。該變數只在程序記憶體傳入。

12/04 既有隔離案件 a59d2e70-f899-4d9e-b940-ea7d3eaf4f21 的收據在 C:/Users/user/.codex/worktrees/1857/Grease-Trap-Design-System/output/local-data/dev021-combination/observer-created-case-1796362559439-19064.json，須搭配原資料庫。中央整合庫若保留該資料，可直接引用。

匿名 preflight 已通過 session／cases 401、start 303、精確 client／callback／S256，服務退出成功。啟動後 stdout 回傳 PID、origin 與 trace 路徑，不輸出 token、cookie 或 code。IPC 傳 stop 可正常關閉 App 與 pool。

瀏覽器測試入口為 scripts/dev038-browser-readback.mjs。verifyGreasePortalLaunch 接 portalPage、appOrigin、caseId、expectedActorId，使用正常已登入 Portal 頁面展開「其他」、點擊 App popup，核對 start／authorize／callback、/cases、清單與同一案件。verifyGreaseBookmark 接同名參數中的 page，使用尚無 App session 的 browser context，核對 callback 返回原案件。readGreaseFixtureId 可載入既有 observer 收據。每個 context 保留原 Portal 資格，App cookie 只在瀏覽器記憶體。

## 待完成的配對與速度

待 Platform 整合協調者提供正式型 handler 入口及中央隔離身分後，配對正常 Portal 點入、每案新碼的撤回／停用／期限／本 App 版本變動、無資格發碼拒絕、僅其他 App 變動。Platform 發碼／換碼／全清單 1/1/0 與 SQL 底層計畫由 Platform／OrgMaster 同窗記錄，Portal 目錄另計。

舊碼沿發碼當時的 numeric assignmentVersion 核對。新碼以 authorizationVersion 摘要核對有效權限，油脂 v5 的 assignmentVersion 應回傳換碼當下的有效數字版本，供 App reader 一致核對。管理員數字可能隨共用發布版號前進，僅其他 App 變動而摘要相同時須可換碼。

2026-12-04 17:20 至 2026-12-11 17:20 台北的 Cloud Run request log 存在性查詢回空陣列，正式樣本數為零。隔離改前／改後需各分已有 Portal session 與經 Google 兩組。仍缺完整端到端樣本，正式速度待自然流量。
