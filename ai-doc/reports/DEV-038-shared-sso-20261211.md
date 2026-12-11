# DEV-038 共用 SSO 消費端驗收

<a id="production-logout-20261212"></a>

## 2026-12-12 正式發布與驗收邊界（已接受）

單站登出修正已發布：維護來源 1d33d085efc63f406899bb524c1c9dc3c4c10c5d，[PR #12](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/12) 正常合併為 59211dfc97258b71c03774795268fc3224b6cc8e；[PR CI](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/actions/runs/48834696780) 與[維護來源 CI](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/actions/runs/48834687326) 均成功。實際 serving revision 為 **grease-trap-prod-logout-1d33d08、100% 流量**，image 為 sha256:b859da50f39e5574068aa9b074145c65fcb487354dcacdb178e2c16cc7b89121。

相容切片從 e3ea4fd 建立，重用已審查的 Referrer-Policy: same-origin，避免 no-referrer 令原生 POST 送 Origin: null 而被嚴格同源 guard 拒絕。compiled bundle 逐 byte 核對只差此一 policy literal，原 image layers、Node、依賴、前端與除 image 外的 runtime 設定保持；無 migration，未帶入主線未發布的本機登入、匯入、session schema 003／004。

正式 Edge「AI測試」於台北 12/12 01:25 完成正常操作：POST /api/auth/logout 回 303，隨後 GET /api/auth/session 回 401。無 App session 時開先前的合法書籤 /cases/new，先出現登入入口；點正常 SSO 後 start／callback 303，回同一路徑且 session 200、顯示同一使用者。未手送 Origin、讀／清 cookie、重複 Google 登入、登出其他站或寫正式業務資料；只關閉本輪新測試分頁，原 Edge 分頁保留。

**正式範圍更正：先前去識別紀錄稱為「原案」的網址實際是 /cases/new，這是建立案件頁，不是已保存案件。本人可見清單顯示「目前還沒有案件」。正式通過的是單站登出與合法建立頁書籤的正常 SSO 回返；正式已保存案件／明細資料讀回仍為無樣本、NOT_VERIFIED。** 不以預設輸入欄位或畫面 200 冒充保存資料，也未自行建立正式案件補驗。

既有隔離真案件 PASS 保留：隔離 PG 的已保存案件 cb2b7739-9938-4fc9-bf61-823776d3fc1c 已實際通過 Portal「其他」原始點擊、session／清單／同案明細 200、合法書籤登入回同案及 1／1／0。相容修正的真 PostgreSQL／原生表單回歸也通過單一 session 登出、另一 session 保持、保存案件書籤回返。這些隔離證據不移作正式保存案件 PASS。既有七日正式自然樣本零筆仍只指原記錄窗口，不外推成本輪人工驗收也沒有請求。

唯一封存索引為 **output/dev038-native-logout-20261212/index.json**，位於保留的原專案 **C:/VIBE CODING/Grease-Trap-Design-System/output/dev038-native-logout-20261212/index.json**。索引 SHA-256：**2df1ab9d6a0ed2c4c369ecfdab09c613fa72dac703cac041cb7f43e148dca124**。其 16 份發布、正式首敗／request metadata、byte／layer 相容與隔離 red／green 檔案均已重新核對 leaf 雜湊；原收據不改寫。

專用 14870 與 58386 已確認釋放，隔離資料保留；未由本案停止共用 65080。以下為 12/11 的隔離封存與逐輪歷史，不代表程序現在仍在執行，也不把隔離真案件與正式 /cases/new 混用。



## 2026-12-11 隔離驗收封存（台北 22:11）

| 範圍 | 實際結果與證據 |
| --- | --- |
| Portal「其他」到原案件、session、合法書籤 | PASS；現役油脂 e3ea4fd，Portal 原始點擊 1/1/0，單筆 2023 ms，不作改前後速度結論 |
| 換碼前撤回 | PASS；原生撤回／拒絕／恢復；code 可能在撤回時提前作廢，與摘要比較分列 |
| 有效資格仍存在但摘要改變 | PASS；雙來源中一般資格自然到期，活碼未耗／未過期、管理資格仍有效，換碼讀一次後拒絕 |
| 唯一資格自然到期、無資格入口 | PASS；活碼到期前換碼404、登入資格提示、API皆401；無資格入口不發新碼；原生恢復後同案200 |
| 另一 App 獨立變動 | PASS；FMS自然到期而油脂活碼仍回原案；反向油脂一般資格到期也已供FMS驗到1/1/0與/payables |
| provider disabled／中央人員停用 | 合成provider停用／拒絕／恢復PASS；中央人員管理停用另列，尚無實跑證據 |
| 改前後速度 | 同資料route A/B已完成：舊兩組各0/3（觀察截止），新各3/3、點擊中位數3.129／2.851秒；另有舊產品token自然逾時一筆；正式七天自然樣本0 |

本表僅記錄當輪隔離結果及真案件 cb2b7739-9938-4fc9-bf61-823776d3fc1c。舊程序其後已停止；目前發布與正式驗收邊界以本文開頭的 12/12 結論為準。下列 PASS 均屬隔離正式型 handler＋受測產品來源，不是正式已保存案件驗收。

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

邏輯 Portal 使用 https://portal.example.invalid 時，DEV038_PORTAL_TRANSPORT_ORIGIN 設為 http://127.0.0.1:14860。wrapper 保持邏輯 issuer／audience，只將測試 HTTP 傳輸導向 loopback。瀏覽器透過本任務自簽 TLS 代理與 host resolver 進入合成網域，代理由每輪 runner 在空閒 loopback port 建立並於結束關閉。

預設沿本輪隔離庫 127.0.0.1:58386/grease_session_test_dev038，以 dev038_case_reader 加入既有 runtime role。隨機密碼僅從 tmp/dev038-case-runtime.private 讀入記憶體。資料庫目錄 tmp/dev038-pg，為本任務所有。fixture 在 tmp/dev038-case.json，本輪案件 0f53e2f3-755e-42f0-88b9-71882794632b、有效 Principal／Employee bob、assignmentVersion 4、authEpoch 1，alice 已撤權。若中央使用自己的同庫資料與正式型 reader，可透過 DEV038_DATABASE_URL 綁定中央隔離庫，並採中央 Principal／Employee／版本。該變數只在程序記憶體傳入。

接入中央 PG 65080 後，基線 PG 58386 已正常停止且讀回 port 已釋放，資料檔保留。中央配對 App PID 23368／14870 持續保留，等待剩餘驗收，owner 為本對話。

後續協調工具斷線後重新查核，原 App PID 23368 與 broker PID 14532 均已不存在，14860 讀回連線失敗。上述保留中的程序狀態已失效。業務案件收據與各輪證據仍在原檔案，恢復需以協調者重新確認的 DB／broker 綁定為準。

主控重連確認同一 PG 65080 仍可連後，油脂現役來源程序已恢復為 PID 32036／14870。匿名 session 401 讀回通過，trace 為 tmp/paired-trace-32036.jsonl。原案件與已通過的行為證據沿用。

12/04 既有隔離案件 a59d2e70-f899-4d9e-b940-ea7d3eaf4f21 的收據在 C:/Users/user/.codex/worktrees/1857/Grease-Trap-Design-System/output/local-data/dev021-combination/observer-created-case-1796362559439-19064.json，須搭配原資料庫。中央整合庫若保留該資料，可直接引用。

匿名 preflight 已通過 session／cases 401、start 303、精確 client／callback／S256，服務退出成功。啟動後 stdout 回傳 PID、origin 與 trace 路徑，不輸出 token、cookie 或 code。IPC 傳 stop 可正常關閉 App 與 pool。

瀏覽器測試入口為 scripts/dev038-browser-readback.mjs。verifyGreasePortalLaunch 接 portalPage、appOrigin、caseId、expectedActorId，使用正常已登入 Portal 頁面展開「其他」、點擊 App popup，核對 start／authorize／callback、/cases、清單與同一案件。verifyGreaseBookmark 接同名參數中的 page，使用尚無 App session 的 browser context，核對 callback 返回原案件。readGreaseFixtureId 可載入既有 observer 收據。每個 context 保留原 Portal 資格，App cookie 只在瀏覽器記憶體。

## 配對歷程、首敗與速度準備

18:33:50 台北的中央 READY 綁定保留於 PG port 65080、dev014_27aa94b27c3c4f018245。油脂現役來源 runtime 於 port 14870 啟動，PID 23368。邏輯 Portal 為 https://portal.example.invalid，傳輸為 loopback 14860，issuer 為 https://securetoken.google.com/isolated-native-project。實際資格 reader 已以油脂 runtime role 讀回版本 6。

正式型 authorize 303 與 token 200 已實際抵達。callback 後的 orgmaster_contract.read_grease_trap_grant_v1 在同一資料庫執行超過 141.98 秒，未等待鎖且 blocking PID 空陣列，App session 尚未建立。第一輪頁面等待逾時及後續 DNS 傳輸診斷均保留。合成網域後改用本任務的 loopback TLS 代理配瀏覽器 host resolver，原生 303 和 cookie 流程得以抵達 callback。查詢證據在本工作樹 tmp/dev038-central-reader-1796985788122.json，trace 在 tmp/paired-trace-23368.jsonl，逐輪瀏覽器結果為 tmp/dev038-central-browser-*.json。OrgMaster owner 已由主控接手 reader 收斂，候選套至同一 PG 後重驗。

上述原查詢已自然結束，資格 SQL 開始至 transaction rollback 的 trace 間隔 156.128 秒。瀏覽器先前已逾時，未觀察最終 callback 回應。協調者套用 OrgMaster 102 後，同一現役 App 程序在原資料庫通過 callback 303、session／案件清單 200，並經正常 API 建立唯一案件 cb2b7739-9938-4fc9-bf61-823776d3fc1c。10:56:23Z 那輪的獨立書籤驗收通過，返回原案件，session／清單／明細皆 200，Principal 一致。收據 tmp/dev038-central-case.json 與逐輪結果保留。

Portal 首頁回 200、JS 資源回 200，但畫面停在「正在確認登入狀態…」，未觀察到 /api/auth/me，HMR WebSocket 回 502。原生「其他」點入仍待 Platform 修正前端載入。10:58:12Z 的下一輪因共用身分在 authorize 回 principal_not_active／403 而停止，未計入速度分母。協調者持續保留 PG 並處理前端。

Platform 以同一資料庫接替 broker，READY 時間為 11:23:39Z。11:25:48Z 那輪原生登入與同案書籤通過，量得發碼目標查詢 1、換碼目標查詢 1、SSO 全清單 0。App 登入連結點入至案件可用單筆 2418 ms。最後一次資格查詢之後的 trace 包含本地 session 完成與後續業務讀回，共 36 次本地 SQL，上游 SQL／HTTP 與新增資格讀取均為零。收據 tmp/dev038-central-browser-2026-12-11T11-25-48-962Z.json、tmp/dev038-central-postlogin-counts.json。此輪 production Portal HTML 已接替，但多個 /_next/static/ 資源為 404，「其他」點入仍待修正。2418 ms 僅屬已有合成 Portal session、從 App 登入連結發起的個別觀測，尚無完整 Portal 點入或 Google 組的改前後速度比較。

104 與 production UI 資產接替完成後，11:48:37Z 那輪原始 Portal 點擊通過。地圖回 grease-trap available，點「其他」的真實連結依序走 launch 307、start 303、authorize 303、callback 303，前端由 / 返回 /cases，讀同一案件。session／清單／明細 200、Principal 與案件一致，點擊至案件可用 2023 ms。該次目標發碼／換碼／SSO 全清單增量為 1／1／0，瀏覽器 console 無錯誤。收據 tmp/dev038-central-browser-2026-12-11T11-48-37-204Z.json。這輪只補受影響的原始點擊，沿用已通過的書籤結果。

正式型 handler 的正常 Portal 點入、App session、原案件與書籤已完成。仍待協調者安排每案新碼的撤回／停用／期限／本 App 版本變動、無資格發碼拒絕、僅其他 App 變動。原始點擊的 1/1/0 已實測，SQL 底層計畫由 Platform／OrgMaster 記錄，Portal 目錄另計。

11:53:18Z mutation preflight 讀回受測者僅有一筆 active 油脂 App 管理任用，無一般資格，且共享未終結交易為空。11:55:09Z 撤回案已暫存新碼並經 ledger 唯讀核對未消耗、未到期，但原生控制器於建立控制者 session 前回 409／DEV070_PLATFORM_OWNER_EPOCH_FIXTURE_REQUIRED，未送出目標撤回。目標 grant ID 與 active 狀態保持，最新交易檢查為空，未認列拒絕案通過。收據 tmp/dev038-mutation-2026-12-11T11-55-09-795Z.json；主控將窗口交還 OrgMaster／FMS，Platform 已恢復控制 actor epoch，待穩定讀回及窗口歸還後使用新 code 重驗。

Platform 後續確認缺少已生效且不同於受測者的控制超管，新增控制者的安全狀態與管理 session 完成步驟受自動核准限制。這曾使五案負向驗收阻塞，後續已由 Platform 恢復控制器，未以受測者本人的管理身分替代。需由主控處理該控制身分前提後，重開第一個撤回／拒絕／恢復窗口。正常 Portal、原案件、書籤與實測 1/1/0 的證據可沿用。消費端採現役來源，本次 PR 為驗收入口及紀錄，整項 DEV-038 尚未驗收完成。

控制器前置修復並由主控歸還窗口後，12:13:26Z 的撤回案完成原生 revoke 與恢復。舊 code 經 ledger 核對未消耗、未到期，撤回後 callback 303 → /login，當時仍餘 53.391 秒，該新 context 的 session／清單／原案件均 401。恢復命令 applied，資格讀回一筆，無活動交易。原腳本另因無資格發碼導向路徑預期錯誤而整體標 FAIL，首敗保留；僅針對本窗口要求的撤回／拒絕／恢復，以機械斷言核對原收據後認列 PASS，沒有重寫原結果或重送命令。核對收據 tmp/dev038-revoke-before-exchange-result.json 引用原始 tmp/dev038-mutation-2026-12-11T12-13-26-817Z.json。

12:17:04Z 原生 revoke→grant 的端到端舊碼拒絕與新碼正控制通過，但未獨立證明版本摘要比較。以原生 revoke→grant 在換碼前恢復有效資格，數字版本 14→16、授權摘要改變，Principal epoch 5 保持。舊碼 callback 303 → /login 時仍餘 18.686 秒，session／清單／原案件均 401；新 code 正控制讀同一案件，三者均 200。收據 tmp/dev038-mutation-2026-12-11T12-17-04-342Z.json。Ledger 後續讀回 consumed_at=12:17:22.514Z，早於 callback 約 12:17:48.355Z，碼在撤回時已作廢；版本比較案例仍待完成，原始腳本的 VERSION_BEFORE_EXCHANGE_PASS 標籤只支持端到端觀察。因果補件 tmp/dev038-version-causality.json 保留原碼的實際 ledger。當時期限控制器尚未就緒；後續已補一般資格期限入口，停用與其他 App 變動仍待安排。

控制器後續已增加既有原生一般資格 writer 的 grant-user／revoke-user 與期限參數。雙來源自然到期案在準備 grant-user 階段遭 statement timeout，409 收據對命令 537bf910-a2e7-4ce0-ad93-eb01795a09de 讀回 found=false；尚未進入發碼階段。額外復原呼叫回 USER_QUALIFICATION_MISSING，首敗與額外失敗都保留。12:28:15Z 終態讀回一般資格空、永久管理任用 7bd58ed2-ea71-4a45-8e9f-7e999507dd30 仍 active、無未終結交易。窗口已交回主控供 OrgMaster 108／109，沒有重送 grant-user。索引 tmp/dev038-natural-expiry-first-failure.json 連至兩份原生控制器收據與終態讀回。

108／109 後，由主控再次分配唯一油脂窗口，13:10:18Z 那輪雙來源案完整 PASS。原生一般資格命令 48096d03-1f3d-4c9b-9124-655a94221078 讀回 found=true、CAS revision 0，期限 13:12:18.878Z。保留永久管理任用，於 13:12:03.725Z 發碼；一般資格自然到期後，目標仍有效一筆、數字版本保持 21，摘要由 e3cec93b… 改回 2dce8565…。13:12:19.382Z 的 ledger 證明 code 未消耗、未過期，來源 session 未撤銷且仍有效，Principal epoch 5。實際換碼目標讀取一次後 callback 303 → /login，仍餘 42.870 秒，該新 context 的 session／清單／原案件皆 401。此案獨立證明活碼版本摘要比較，與先前撤回造成 code 提前作廢的結果分列。

原生 revoke-user 命令 709687d6-b8b6-4a50-9c68-a1782810f75b 讀回 found=true、CAS revision 1，將一般資格退休。管理任用保持，摘要還原至原值；新碼同案正控制 session／清單／明細均 200。完整收據 tmp/dev038-natural-expiry-2026-12-11T13-10-18-246Z.json。此輪雙來源案到期後仍有管理資格，不能替代「到期後資格為零」案例；停用、零資格自然到期及其他 App 獨立變動仍待完成。

舊碼沿發碼當時的 numeric assignmentVersion 核對。新碼以 authorizationVersion 摘要核對有效權限，油脂 v5 的 assignmentVersion 應回傳換碼當下的有效數字版本，供 App reader 一致核對。管理員數字可能隨共用發布版號前進，僅其他 App 變動而摘要相同時須可換碼。

2026-12-04 17:20 至 2026-12-11 17:20 台北的 Cloud Run request log 存在性查詢回空陣列，正式樣本數為零。隔離改前／改後需各分已有 Portal session 與經 Google 兩組。仍缺完整端到端樣本，正式速度待自然流量。

主控後續以正式 control/active.json 與 Cloud Run 核對改前 Platform 為 ab115aefc458d7a6d9bdf06f5410b481fcbd8e2e、revision jenfu-platform-prod-4b7f2ab0d214、image sha256:54d92c8ba7940ca37ce94bb1fa018bc0c33b8edda596f2adfc7273c33d8e08e9、release PLATFORM-20261210080630002（FINALIZED／RELEASED）。本任務將該 Git 原碼解出至 tmp/dev038-platform-before，壓縮檔 2,608,174 bytes，沿共用既有依賴；未啟動、未 build、未連共享庫。已準備同一合成 HTTP transport wrapper 的舊產品模組入口 dev038-before-broker.ts，靜態相對 import 路徑齊備，尚未執行。後續沿 Platform 共用舊版 broker 採樣，以同一油脂 e3ea4fd／同案比較。若使用現有依賴或目前 schema，結果須標為該固定環境中的 Platform 原碼路徑比較，與正式容器及完整改版前狀態分別註明。

13:13:33Z 終態讀回一般資格 retired、永久管理任用 7bd58ed2-ea71-4a45-8e9f-7e999507dd30 active、無活動交易。原生一般資格只支援 active／retired；獨立停用案例須由中央 owner 的整人停用／恢復入口執行，不能重複認列撤回。主控排整人停用與 FMS 共用一次中央變動，於兩站 App 獨立改權後執行。

FMS 交叉改權唯讀觀察器已備妥 tmp/dev038-other-app-observer.mjs，未發碼。啟動後將暫存油脂 code，將不含 code 的就緒／到期狀態寫至 tmp/dev038-other-app-code-ready.json，最多 45 秒等待既有 FMS writer 完成單筆撤回；實際讀回 FMS 零筆、油脂仍一筆且摘要相同、code／source session 仍有效，才放行油脂 callback 並讀原案件。FMS owner 負責原生撤回及恢復。零資格到期準備入口 tmp/dev038-zero-qualification-expiry.mjs 使用短期一般資格、發碼前撤回管理任用、自然到期後驗零筆與換碼拒絕，再恢復管理資格及退休一般資格；尚未執行。

13:22:45.667Z FMS 原生有限任用到期，油脂以同一人、同一資料庫完成另一 App 獨立變動案。FMS 設定命令 0afdcaa8-c2bd-481d-91a8-6f8133ff6945，油脂 code 於 13:22:30.873Z 發出，原定 13:23:30.873Z 到期；讀到 FMS 由一筆變零筆時，油脂仍一筆、數字版本 22 與授權摘要 2dce8565… 保持，ledger code 未消耗、來源 session 未撤銷、Principal epoch 5。實際換碼目標查詢一次，callback 303 返回 /cases，session／清單／原案件皆 200，callback 時仍餘 43.751 秒。油脂觀察器無資格寫入，FMS owner 沿原程式負責恢復及終態。收據 tmp/dev038-other-app-2026-12-11T13-20-52-579Z.json，結果 OTHER_APP_NATIVE_EXPIRY_OIL_LIVE_CODE_PASS。此為新 authorizationVersion 碼的實際行為；數字改變但 SHA 相同的案例及舊碼 numeric 相容證據另由 Platform owner 記錄，不混記本輪版本保持的觀察。

13:31:27Z 零資格到期案準備一般資格成功（24445cc9-794e-49b7-bc2f-d60f85c6071f，CAS 2→3），但 14862 原生管理 revoke 在發碼前回 409 FMS_PUBLICATION_WRITER_REQUIRED，命令 8b697c48-cad1-444f-a15b-0027c865544e 讀回 COMMAND_NOT_COMMITTED。未發碼、未公開到期配對 ready 檔。恢復沿原生 revoke-user 18e80de0-be01-4196-b80a-30637412da04（CAS 3→4）。13:32:13Z 終態一般資格 retired、原永久管理任用 active、活動交易空；此輪 FAIL 保留於 tmp/dev038-zero-qualification-expiry-2026-12-11T13-31-27-507Z.json，原始 409 收據 tmp/dev038-expiry-receipt-1796995896524.json。

後續只替換 task driver 的管理 writer 呼叫，重用 FMS 既有 native-control.ts 內正常 publishAfterOrgmasterPdmRevocation，再提交相同 OrgMaster 原生命令，不手設 writer GUC、不繞過 fence。該 coordinator 比較原生 FMS 權限效果，無影響不派送撤銷。tmp/dev038-native-admin-coordinated.mts 已通過同共享庫的唯讀 preflight，第一次 Windows ESM URL 載入錯誤修正為 file URL 後成功，當時沒有寫入。一般資格仍沿 14862；新輪零資格到期案另存新收據。

為補實際上游錯誤與 UI 觀察，僅 task transport wrapper 追加不含 token 的 token status／errorCode trace，正常停止原 PID 32036 後以相同產品 e3ea4fd、相同資料與設定恢復。新 PID 34524、port 14870，trace tmp/paired-trace-34524.jsonl；產品 source 未改。

13:34:04Z 新輪零資格自然到期案完整 PASS。一般資格 090e22bd-526f-48a9-b39c-2fd11c73bc6a（CAS 4→5）有限至 13:37:05.481Z；管理任用經既有 publication coordinator 原生撤回 651c831f-ebc6-4bf8-ae2b-c9ba893eace0。發碼 13:36:49.809Z，原定到期 13:37:49.809Z。一般資格自然到期後目標零筆，code 未消耗、未過期，source session 未撤銷且有效、Principal epoch 5，實際換碼目標讀一次，callback 303 → /login 時仍餘 42.623 秒。瀏覽器 main 實際文字為「登入未完成／請確認帳號具備本應用資格，或重新開始登入。」，未顯服務故障，session／清單／原案件 401。

無資格初始入口另觀察 launch 404，start → authorize 303 → Portal /login（隔離 UI 此路徑 404），期間油脂新 code 數零。不能將最終 /login 404 誤稱 authorize 直接404，原輪路徑斷言差異已保留。本 App 的到期 callback 則明確返回自己的登入頁200與資格提示。原生恢復管理任用 7de549b6-bcf9-4fa1-a537-13b03a9d046e（新 grant b667012f-e6ed-4b9e-911b-4d4a167e9d24），退休一般資格 ce1ea1fb-4cac-4f85-994d-10667ac084eb（CAS 5→6）；新碼 session／清單／同案均200。完整收據 tmp/dev038-zero-qualification-expiry-2026-12-11T13-34-04-964Z.json。13:38:14Z 終態一般資格 retired、永久管理任用 active、活動交易空，窗口交還。

實際 token trace 配對為 13:37:07.118Z 回404、13:37:43.353Z 回200，見 tmp/dev038-zero-expiry-token-readback.json。errorCode 欄為 null，原因為 observer 只選 response.error，未保留本文 code；不能推定精確錯誤碼。補件第一次對精確 errorCode 的斷言失敗，未改寫原 trace／PASS 收據，也未為此重跑已通過案例。狀態、自然到期與 UI／無新 session 證據均直接讀回。

反向 FMS 觀察器上輪因 freshness guard 未發碼，未認列通過；主控確認 watcher 已於13:39:01Z 啟動後，只授予一般油脂資格52a17057-6d71-443e-9cd1-7c4512033d14（CAS6→7），保留永久管理任用。期限13:42:07.094Z，油脂摘要1b67163f…隨自然到期還原ad61c987…，數字版本25與管理任用不變。FMS自有新碼於13:41:53.697Z發出，後續FMS owner收據other-app-independence-1796996531679.json為PASS、1/1/0、原/payables資料讀回。油脂僅提供原生任期，未交換認證材料。

原生退休命令521ec027-eb35-4d48-967a-d08b2c2b0e5b（CAS7→8）完成。油脂收據tmp/dev038-fms-reciprocal-boundary-1796996538467.json，13:42:45Z終態一般資格retired、永久管理任用b667012f-e6ed-4b9e-911b-4d4a167e9d24 active、活動交易空，窗口已交還。待Platform接替broker提供provider disabled控制；該合成provider consumer驗證與中央人員管理停用分列，不把兩者混稱。

Platform於13:43:43.232Z接替broker，保留原PG與資料；合成provider初值disabled=false、consumer-provider-only、centralManagementTested=false。第一個雙READY控制窗與FMS碼曾逾時，油脂freshness guard沒有發碼；後續觀察器改為等待FMS standby，再先發油脂碼。主控依COO結論取消「兩站必須同持短效碼」要求，唯一Platform控制器改按各站獨立切換，不把同步排程當產品驗收條件。原前置失敗未認列PASS。

13:50:10Z油脂provider停用消費端案PASS。碼13:50:12.487Z發出，至13:51:12.487Z有效；觀察到disabled=true後，ledger仍未消耗、來源session未撤銷且有效，Principal epoch5。callback303→本App /login，仍餘38.445秒，登入資格提示及session／清單／同案401；Platform恢復disabled=false後，新碼同案三端200。實際token trace回401與200，精確本文錯誤碼未記錄。完整收據tmp/dev038-provider-disable-2026-12-11T13-50-10-310Z.json。此只驗合成provider consumer，未動PG／中央人員／正式Firebase，不認列中央人員管理停用。

管理writer原始journal由本任務建立的.local/dev068-target-sso移至tmp/dev038-coordinated-native保留，避免混入提交。對應完整proof仍另存tmp/dev038-native-coordinated-*.json，沒有刪除或改寫。

## 同案隔離 route A/B 結果

改前來源ab115aefc458d7a6d9bdf06f5410b481fcbd8e2e（14859），候選來源a0a5d7f7f1da396ba411a4edde07e7ff423f2f15（14860）；同一現役油脂e3ea4fd、同一PG65080、同一受測者與案件。採樣前後共四次油脂目標快照完全相同：有效一筆、數字版本27、授權摘要ad61c987…；最後一般資格retired、永久管理任用active、活動交易空。這是當前隔離schema與共用Portal UI的舊／新route比較，不是重播舊正式資料庫或正式IAM／Google。

| 分組 | 穩定改前完成／樣本 | 改後完成／樣本 | 改後點擊至案件可用中位數 | 改後流程至同案讀回中位數 |
| --- | --- | --- | --- | --- |
| 已有Portal session | 0／3（觀察器TimeoutError） | 3／3 | 3.129秒 | 8.720秒 |
| 新建合成Portal session | 0／3（觀察器TimeoutError） | 3／3 | 2.851秒 | 8.570秒 |

六筆改後均讀回同一actor、清單含原案、明細同案且三端200，每筆1／1／0。兩組每筆使用新browser context；各transport切換時用相同產品重開本任務App，broker及OS快取保留，沒有丟棄warmup。樣本少，僅列中位數，不報p95；改前完成樣本為零，不計算速度改善百分比。

兩邊相同的觀察界線是Playwright單一步驟15000ms，不是整輪固定15秒：改前完整attempt約25.315～28.045秒。案件可用事件為helper看見/cases及原案件連結，再核對session／清單／明細200。點擊計時從真實Portal連結click至該案件可用事件；流程計時另含Portal畫面／menu準備及同案讀回，兩種數字不混用。合成重新登入包含fixture session建立，不是Google互動時間。

原輪tmp/dev038-speed-2026-12-11T13-57-10-764Z.json仍保留六筆觀察器截止。FMS原生replace在13:59:16Z prepare，最後一筆與之重疊，分類tmp/dev038-speed-before-window-classification.json；其餘先前完成但因全App資料後續變動，沒有與新輪直接混池。主控重新分配無改權窗口後，以固定資料補兩組各三筆，穩定改前tmp/dev038-speed-2026-12-11T14-05-41-064Z.json、改後tmp/dev038-speed-2026-12-11T14-09-22-075Z.json。配對機械核對與數值在tmp/dev038-speed-paired-result.json。

穩定改前底層代理實際留存HTTP200共60、303共12、307共6（含資產及前台流程，非token後端回應），不能把六筆觀察器截止全稱為產品自然HTTP失敗。每輪關閉context後等待共享交易排空才續跑；沒有觀察到SQL timeout，未宣稱SQL失敗。

另按主控要求留一筆獨立自然終態診斷，不放入上述三筆分母：明示總上限120000ms，實際45172ms即觀察到產品callback303→/login。途中/api/platform-map 200於10.880秒、/api/auth/me 200於13.546秒、launch307於24.355秒、authorize303於35.108秒。App trace證明metadata200後，對舊broker的token請求10002ms觸發TimeoutError，符合現役產品10000ms交換期限；尚未碰觀察器120秒上限。收據tmp/dev038-speed-terminal-2026-12-11T14-03-42-792Z.json與tmp/dev038-speed-natural-terminal-http-trace.json。底層token最終HTTP與逐query SQL錯誤碼未直接留存，只記到App端逾時與callback終態。

採樣完成後App恢復候選14860傳輸，PID32204、port14870，trace tmp/paired-trace-32204.jsonl；原案與fixture按主控要求保留。原PID16924（舊transport）已正常停止，舊、新browser runner均自行關閉。14859／14860／65080由Platform owner保留供FMS接續，油脂不停止共用服務。油脂產品程式未變，本PR為共用驗收helper與紀錄，不需要油脂runtime正式部署；自然正式七天樣本仍為該已記錄窗口0筆，正式速度待自然流量。

交付前再次沿既有gcloud唯讀讀回Cloud Run：latestReady及100% traffic仍為grease-trap-prod-00002-5v6，映像仍為本文076dbbd9…摘要。未建立新油脂revision或執行資料遷移。helper的ESLint、Prettier、Node語法與diff check已通過，PR沿既有candidate CI交付；這是本owner的驗收實測與自查，不宣稱獨立QC或真人正式驗收。
