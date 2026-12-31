# SPEC-004｜油脂截留器計算系統接入 Jenfu Platform

[DEV-039](SPEC-039-case-acceptance.md#autonomy-p0) 的中央查核與案件驗收 取代相衝的舊條文，現役及回復版依原契約保護至驗收通過。

**DEV-038 · 獨立新版與舊版並行 · 2026-11-30**。使用者指定 Platform「其他」分類啟動獨立新版，使用 Platform 登入與新版後端。現行 Firebase Hosting、匿名登入、Firestore 和舊網址持續使用。兩端案件各自保存，切換日及既有案件移轉由使用者後續決定。

<a id="cases-login-health"></a>

## DEV-038 · 新版案件入口與登入後讀取（2026-12-13）

**P1 · DEV-038**　來源 ID [`JENFU/DEV-015#six-app-health`](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/31a9ad16a29fcc8e37a44bcad21a692756e736f8/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#six-app-health)。依[共用量測與成長測試](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/31a9ad16a29fcc8e37a44bcad21a692756e736f8/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-measurement)回填本站版本、樣本、失敗及未驗範圍。沿[相容、回復與退役條件](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/31a9ad16a29fcc8e37a44bcad21a692756e736f8/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#health-retirement)獨立交付。本節為新一輪開發契約。

**接手基線。** [DEV-038 交接紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/codex/firebase-refactor/ai-doc/reports/DEV-038-shared-sso-20261211.md#production-logout-20261212)記載正式登出修正 [#12](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/12) 與已驗範圍。12/11 隔離 Portal 點入單筆 2,023 ms，發碼、換碼、全清單為 1／1／0。12/12 正式驗到登出、空清單及 `/cases/new` 書籤返回。該路徑是建立頁，已保存案件讀回僅有隔離證據。此次只處理新版。

### 實作範圍

1. 從 Platform「其他」選油脂截留器，依註冊的 `grease-trap` 和既有 v5 交接進入 [SSO](../../server/auth/sso.ts)，以[本站 Session](../../server/auth/session.ts)記錄必要資格與期限。有效本站登入重開直接讀資料，無登入保留合法目標並回到原案件。合併重複 Session 讀取，身分確認後載入有資格同仁共用的案件清單。案件詳情、歷史、報告與未開啟計算模組按需取得。
2. [案件 API](../../server/app.ts)每次核對身分與有效資格，維持同仁共用，建立者僅供追溯，每次受保護操作驗 Platform 登入，不逐次重查上游角色。逾時時提示重試，不清除有效登入、不把失敗當空清單。背景頁不輪詢完整清單，回前景依版本及有效性更新。切換使用者清除舊 Session 的顯示結果與未共用草稿，重新以當前資格讀取共用案件。
3. 沿現有資料庫變更清單和啟動器核對必要差距。保留本機既存資料採納、歷史來源與摘要驗證。若已有等效機制只附證據，無須新增共用框架。僅在新版切換及相容回復均驗過後退役新版內部重複路徑。舊 Firebase 網址、匿名登入、Firestore、原案件、報表與計算公式維持原樣，本輪無移轉或下架。

### 可重現驗收

- 用 `tests/integration/platform-session.pg.test.ts`、`tests/integration/platform-cases.pg.test.ts` 及隔離 PostgreSQL 準備有資格的 A、B、無資格 C 及空庫。依使用者決策，A 建案後 B 從 Portal 進 `/cases`，`/api/auth/session` 200，`/api/cases` 顯示同一共用案件，原書籤、歷史與報告均可讀。C 無資格、B 撤權後，入口、舊書籤與 API 均不得洩漏案件資料。空清單、無權、來源中斷各自顯示。
- 沿[單一目標驗收](#shared-target-sso)驗撤回、停用、到期、版本變更及無關 App 改動。另驗登出 303 後舊 Session 401、合法深連結能重新登入、暫時 503 可復原且無重導循環。取同一案件前後資料比對，驗登入優化未改動業務結果。
- 已登入重開、跨站、切頁 p50／p95 分別 ≤1／2 秒、1.5／3 秒、300／800 ms。分報清單就緒與案件開啟。正式有權使用者尚無既存案件時保留缺樣，不為驗收建立正式案件或借他人資料。

### 本輪耐久與共用案件核對

依 2026-12-13 22:54 使用者決定，六站各測連續 **6 小時**。本站沿用已啟動的同一程序，自真正進入交替操作與閒置負載時計算，已跑時間計入。達 6 小時後取第一個完整輪次，記錄實際起訖、程序與原始退出狀態。舊啟動參數只供追溯。每輪有重開及書籤，每五輪加跨站，每十輪驗 503 復原。依原始時序核對閒置請求、失敗、CPU、RSS、連線池與等候。

共用案件依有資格 A 建案、有資格 B 讀取、無資格 C、B 撤權後四種條件，對照清單、案件、歷史、報告及舊書籤。另分未建立應用 Session 的 401 與已登入但無資格的 403。

**2026-12-14 [隔離驗收紀錄](../reports/DEV-038-shared-sso-20261211.md#cases-health-20261213)。** `c3eb466` 連續負載 6 小時 1.456 秒。滿時已完成 711 輪，含收尾共 712 輪，1,567 次操作無錯，資源已清理。依新時限中斷後，原 72 小時啟動器記失敗，未執行末次資料庫相等比對。同案權限另驗 35 次 API、25 次書籤，均符合預期。

歷史量放大十倍，混合旅程書籤 p95 首批增幅 14.4%，超過 10% 門檻。同一登入單獨交替讀書籤的增幅為 1.1%。後續獲准的混合補驗增幅 −1.4%，十人併發 10/10。這批測具池上限為 5，本站兩條連線的證據見[七站容量](#seven-site-capacity)。

### 候選與回復

[本輪證據、成長測試與重跑入口](../reports/DEV-038-shared-sso-20261211.md#cases-health-20261213)。一般同仁與精確指派本 App 的管理員沿用同一資格。「共用」限已保存的案件及其歷史。分頁切換身分後，畫面與未送出的草稿須重新隔離。案件 API 的身分提示僅可用於拒絕不一致的請求，授權仍以本站 Session 與交易鎖為準。

新版清單使用 `GET /api/cases?view=summary-v1`，僅回傳顯示與篩選欄位。有效身分再次回到前景時帶上該分頁的 ETag，權限核對後才可回 304。未指定 view 的原格式仍供舊客戶端與驗收工具使用，舊版後端忽略新參數時前端可沿用完整回應中的同名欄位。未修改 SQL，維持 001–004 與本機專用清單。退役完整清單前由本站核對消費端、整個背景週期及可回復映像。本輪不切流，不將 12/12 正式舊映像視為可讀新版 Session 結構的回復證據。

<a id="shared-target-sso"></a>

## DEV-038 · Platform 單一目標 SSO 的油脂截留器驗收（2026-12-11）

受測入口為 Portal「其他 → 油脂截留器計算系統」，application ID `grease-trap`，資料庫 app key `grease_trap`。12/04 17:20 至 12/11 17:20（台北）查到本正式 Cloud Run 服務請求 0 筆，尚無該窗口的登入速度基線。先用現有隔離資格與合成案件驗證，沿用原接入任務已驗證的操作權限。[Platform DEV-015 共用實作與 SQL 判準](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/31a9ad16a29fcc8e37a44bcad21a692756e736f8/ai-doc/specs/DEV-015-portal-login-performance-and-pdm-publication.md#shared-target-sso)

- **成功路徑。** 從 Portal 正常點入，經 `/api/auth/jenfu-sso/start` 和 callback。資格有效且同版時，「案件」頁 `/cases` 可操作，`/api/auth/session` 回 200，以同一 session 讀 `/api/cases` 並開啟本人有權的案件；另一人無權的案件不可讀。另由合法案件深連結登入，確認返回原案件。[應用入口與 session](../../server/app.ts)
- **授權變動。** 每案重新發碼，再分別撤回、停用、跨過任用有效期限或變更該人的油脂 App 授權版本；舊 code 的換碼均拒絕，瀏覽器沒有新案件 session。原先無資格時入口不可啟動且發碼拒絕。只改另一 App 的獨立任用，油脂原 code 仍可換碼並讀回案件。沿原 OrgMaster writer 與隔離 fixture 執行。
- **查詢與速度。** 核對 Platform 此目標的發碼查詢 1 次、換碼版本查詢 1 次、SSO 全 App 清單 0 次；Portal 展開目錄獨立計數。App 沿既有 observer 核對建立 session 的資格讀取與後續案件讀取的中央有效性查核，上游角色重算 0 次。以同帳號類型、入口與相近負載，比較改前後點入至案件可用，分既有 Portal session／經 Google，列受測版本、樣本數、耗時與失敗率；量足再報 p50／p95，token 算在 callback 內。正式成效待自然流量。

## 使用者從哪裡進入

正式入口為 [Jenfu Portal](https://jenfu-platform-prod-9536592944.asia-east1.run.app)。新版由 [獨立 Cloud Run](https://grease-trap-prod-9536592944.asia-east1.run.app/cases) 提供，既有案件繼續從 [Firebase 原入口](https://jenfu-grease-trap-calculator.web.app/cases) 開啟。2026-12-01 已完成新版後端、中央 SSO、OrgMaster 資格管理與 Portal 入口部署。入口依同仁的有效應用資格顯示，實際授予人員由既有 OrgMaster 管理流程決定。

同仁登入 Jenfu Portal，在系統目錄展開「其他」並點選「油脂截留器計算系統」，進入 `/cases`。已有有效 Portal 工作階段的人可完成身分交接，無須再輸入帳密。從書籤開啟案件或某版報告時，登入後返回原資源，應用後端先檢查該人對該案件與操作的權限。入口未設定或維護時，Portal 停止啟動本應用，其餘入口照常使用。

工程人員接著沿現有流程建案、選擇算法與任務、計算、保存、開啟歷史版本及輸出報告。案件與報告仍共用 `GTC-YYMMDD-00` 編號，保留原有版次、快照與正式報告直接輸出的流程。

## 已確認的資料與授權邊界

| 使用者決策 | 系統行為 |
| --- | --- |
| 同時使用兩套前後端 | 舊網址照常開啟 Firebase 版。Platform 的「其他」只開啟獨立 Cloud Run 新版。兩個環境的前端各自建置，案件資料彼此獨立，舊 ID、書籤、歷史報告繼續由原系統提供。 |
| 新版採單一應用資格 | 由 OrgMaster 經既有管理身分明示授予。有效使用者與精確指派本 App 的 application_system_admin 均共享新版案件，具備全部查閱、編輯、出報告及永久刪除能力。本 App 管理員的完整能力適用正式與本機模式。一般無資格者、其他 App 管理員與僅有平台超管資格者均須取得本 App 的有效任用。 |
| 授權建置與發布 | 在既有 Platform 正式／非正式專案與費用帳戶內，建置此應用自己的 Cloud Run、服務身分、schema／角色與最小必要 IAM／Secret。OrgMaster 的資格與撤權開發及必要發布已納入。實際人員授權由業主管理流程處理。 |

Firebase 版現況與兩端架構分工見 [ADR-013](../decisions/ADR-013-parallel-platform-application.md)；舊版技術契約見 [ADR-009](../decisions/ADR-009-static-firebase-spark-spa.md)。本次正式目標為兩套入口可同時操作。後續切換、資料匯入、雙寫或刪除舊資源各需另有決定。

## 責任與開發順序

| 切片 | 主責與交付 | 可接續的條件 |
| --- | --- | --- |
| 1. 對齊應用識別與准入 | Platform 主控在自身任務索引定位或建立本應用接入任務。資料庫 app key 為 `grease_trap`，Portal application ID 為 `grease-trap`；兩端確認唯一識別、各環境 origin、精確 callback、資格來源與操作對應。OrgMaster 負責中央資格與授權發布。 | 兩端可按同一組綁定製作隔離候選。Portal 入口可先開發，對正式使用者的啟用留待聯測。 |
| 2. 建立應用工作階段 | Platform 提供既有單次身分交接；本系統後端依 DEV-013 驗證及兌換綁定 client、callback 與 PKCE 的一次性 code，取得穩定 Principal，核對有效資格，簽發本應用 host-only session。回跳限本應用合法路由。 | 既有工作階段與首次取得資格者都能走正常入口；交接遭取消、過期、重用或資格不足時可安全結束。 |
| 3. 將案件讀寫交給後端 | 本系統保留計算核心與報告 renderer。前端經應用 API 查詢、儲存與刪除案件；後端判權及驗證業務約束，保留版本衝突檢查、舊版封存與新版建立的原子性。依 DEV-010 規劃自有 `grease_trap_core`／`grease_trap_contract`、migration ledger 與分離的 runtime／migrator 身分。 | 可與身分交接並行開發；兩者整合後，受保護案件的所有讀寫均受相同判權約束，包含直接網址與舊用戶端。 |
| 4. 驗收與切換準備 | Platform 主控串起相關候選；各專案負責自己的程式、發布及回復。本系統驗證兩套獨立入口與各自資料的讀回。 | 下列並行案例通過後啟用新版；舊 Firebase 版照常服務。 |

後端建立每個工作階段時只解析一次有效權限，綁定 Principal、授權版本與操作範圍。一般讀寫逐次確認 Platform 登入、案件範圍與狀態，不向上游重算角色。中央要改權時，先使受影響舊 session 失效並阻擋舊版權限提交，取得 DEV-015 撤銷證明後才發布；確認應用已讀到新版本才恢復登入。發布結果不明時，僅暫停受影響帳號與應用。正式上線前，各 owner 依既有契約驗證容量、環境隔離、備份還原與回復。[Platform 接入規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/AGENTS.md) · [共用架構與環境基線](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md) · [DEV-015 授權契約](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-015-authentication-authorization-boundary-refactor.md#platform-app-authorization-onboarding)

## 開發交接

整合驗收工具由本 App 的 `scripts/dev021-bind-observer-trace.mjs` 將 task-only preload 綁至既有私有整合環境檔。12070 的啟停由 Platform controller 管理，冷啟後以實際 listener／worker PID 核對 preload hash。`scripts/dev021-grease-coverage.mjs` 只讀取產品來源、實際油脂 helper／trigger／relation 的 hash與參照資訊；若有未覆蓋 helper、動態SQL或其他上游transport，須先補齊覆蓋。driver零值只能支持其攔截範圍，一般業務上游零查詢需同時具備呼叫圖、DB helper覆蓋、同來源正向控制與worker hook-ready。trace只記錄counts／hash／函式分類、PID及HTTP狀態，保留參數與認證材料的私密性。

中央用 Node `fork` 加 IPC 啟動 `scripts/dev021-grease-observer.mjs`，cwd 為本工作樹，預設私有根目錄為 output/local-data/dev021-combination。ready 僅讀狀態；中央窗口就緒後以 arm 提供 applicationId=grease-trap、ready=true、windowId、targetIdentityId、targetPrincipalId、targetEmployeeId、實際 workerPids，管理員案例加 requireAdmin=true。arm 會讀真 OrgMaster v2 並核對精確管理員定義。login 支援 Portal目錄與歷史書籤，read／save／browser驗原生案件與報告；standalone／standaloneSave／standaloneLogout驗兩模式資料與身分；negative需中央指定Principal／Employee並先讀回無本App有效資格。stageOldLogin在原生code有效期內準備舊交接，中央沿原native命令撤權後用rejected、oldLoginRejected驗舊session及舊交接拒絕，再以authority／login／save確認正常恢復。observer不寫中央任用，中央的CAS、prepare／publish／restore及receipt由其原owner負責。finish核對受測來源hash並關閉IPC；每次結果按runId保留，失敗證據可回查。

中央合成 HTTP 案例以 `GREASE_OBSERVER_NEW_CASE=true` 啟動上述 observer，不載入或改寫舊 `central-standalone.json`。主控先指定中央測試 identity／Principal／Employee，由 Org 唯一 writer 正常 grant 並讀回有效版本，才送 `ready → arm → login → create → save → revision → save → read`。`create` 透過受保護 API 建立本輪唯一案件，先保存意圖及唯一 title，再保存成功 ID；回應未知不得重送，須先依 title 做正常讀回。`revision` 只封存本次新建案件，核對歷史版次、原報告 snapshot hash 及歷史報告。兩模式接著可用 `standalone → standaloneSave → read → standaloneLogout` 核對同案資料與獨立身分。所有合成登入結果明標 `central-test-http`，不能替代真人 Google 證據。

若工具檢查範圍需分段，可結束已完成的 observer 後，以 `GREASE_CASE_FIXTURE_FILE=observer-created-case-<runId>.json` 載入其成功建案收據；不要啟用新案件模式，也不要覆寫舊 fixture。新 observer 仍須重新核對 arm／正常登入並保留自己的來源 hash。`rejected` 對同一舊 session 分別驗 session、案件 GET 與有效 CAS 計算命令均為 401；恢復前後的舊交接須各用獨立 slot，不以重用已消費 code 的拒絕替代。

兩個 slot 還必須使用各自正常建立的中央合成 Portal session。中央 ledger 對 `(sessionId,clientId)` 只保留最新 code；只分開 PKCE jar、共用來源 session 會使第一份 code 在撤權前已被第二份取代。`stageOldLogin` 因此在記憶體內隔離 Portal cookie jar，正常測試登入並核對同一 Principal，檢查兩份來源 session cookie 不重複後才啟動原生 PKCE；不輸出來源 cookie 或 code。舊工具的 HTTP 拒絕觀察保留，但第一份 code 的撤權因果判定必須補驗，不能以來源覆蓋或恢復後的另一份拒絕代替。

補驗時可輸出單向 `codeDigest` 作 owner 對帳，原始 code／cookie 仍只在 observer 記憶體。Platform owner 在兩份交接暫存後，以既有 ledger 的唯讀介面回傳這兩個 digest 的 active 狀態、精確 expiresAt 及來源 session 互異的去識別證明；不得用會消耗 code 的交換作存活正控制。正常交換正控制使用第三個獨立合成 context，放在一般業務計數窗外。確認兩份均未被 supersede／使用且未到期，再觸發 Org 正常撤回；callback 拒絕時間須逐份與原 expiresAt 對照。

2026-12-04 最小因果補驗已在 `5239edb6` 完成：兩個獨立 source session 的 code 於撤回前均經真 ledger／來源 session 唯讀證明 active、未消耗及未撤銷；正常 Org 撤回／恢復兩次皆 ACK、pending0。撤回後第一份及恢復後第二份的實際交換回應皆400，與精確 expiresAt 比對仍餘44.994及33.012秒；舊 session／案件 GET／有效 CAS 寫入前後皆401。恢復後新登入沿原案件讀／保存181／讀成功，保留歷史，正常登出401，observer 17項全部通過並 exit0。來源及 DB coverage hash 未變。私有收據位於 output/local-data/dev021-combination/synthetic-r2-causality-completed-20261204.json，連結 Platform ledger proof、Org completed及observer來源。曾在非同步新登入／保存結果落盤前檢查完成訊號而失敗，首敗保留；讀回成功後只重新檢查並提交完成訊號，未重送業務命令。原同 source session 的因果失敗亦保留。

證據範圍：上述撤權因果為中央合成 HTTP，不能稱真人 Google 撤權；真人 Google 的正常登入、建案、計算存版、歷史報告與登出後書籤登入返回由 Platform UI 證據另行支持。一般業務上游零查詢由實際 worker driver／HTTP計數、同來源登入正控制及完整 DB 呼叫圖共同支持：四個本 App helper 的實際函式 body 對應 migration／local來源，三個自訂 trigger，七張 ordinary table，無RLS／policy／view／rewrite／foreign table／跨schema FK／dynamic SQL／巢狀上游參照；前後 hash 一致。追加的 PG runtime 函式統計窗仍為 NOT_MEASURED，不冒稱已量測。OS PDF另存 NOT_VERIFIED，原 DEV-021 必需報告讀回已由保存 snapshot 與書籤返回證據涵蓋，不另加列印存檔 gate。兩模式既有共資料與隔離拒絕證據按未變產品來源重用；舊 Firebase入口及使用者保留庫未變。

撤權窗口由主控串接，observer 不送任用：先完成 Org revoke preview／CAS，再以 `stageOldLogin` 的不同 `slot`（例如 `after-revoke`、`after-restore`）各留一份獨立舊交接。Org 正常提交並讀回 native hook／publication 收據後，送 `rejected` 及 `oldLoginRejected(slot=after-revoke)`；Org 以新 CAS 正常恢復後，先送 `oldLoginRejected(slot=after-restore)`，再 `authority → login → save → read → logout → finish`。兩份舊交接均須在 50 秒內開始拒絕探測、55 秒內取得實際交換回應；逾時或 provider／network 失敗不能算撤權通過。一般業務零上游的量測窗口必須隔開 grant／login／authority probe／正控制與其他 caller；driver 計數搭配來源與 DB helper 覆蓋，若追加 PG function 統計，由 PG owner 控制既有設定、精確函式 before／after 及正控制，不改 runtime 權限。真人 Edge 登入／報告已取得的證據與後端合成案例分開引用；預設 PDF 為瀏覽器列印，實際另存另驗。

2026-12-03 管理員全權更新採既有 `orgmaster_contract.read_grease_trap_grant_v1(principalId,employeeId)`。正式 App 後端核對 Principal、Employee、assignmentVersion 與有效期間後，將資格快照綁到原生 session，所有案件操作沿同一 server guard。OrgMaster 負責將精確本 App 的有效管理員任用（含權威 catalog／definition 綁定）納入此投影及原生撤權流程；本 App 只消費原有四欄回傳，無另一份角色 catalog／definition hash。有效的一般使用者與本 App 管理員均可操作本產品全部案件 API。主控需以實際 owner 候選證明精確 App、任用失效與版本切換。管理員操作仍受案件版次、計算前提、不可變歷史及交易檢查約束。

單機使用同一 session 快照與 guard，身分及任用由 `grease_trap_core.local_people` 提供，`administrator_application_id='grease-trap'` 明示本 App 管理員，完整能力由後端推導。前向遷移 `db/local/002_app_administrator.sql` 由既有 ledger 追蹤，為既有管理員補上該任用並撤銷受影響舊 session。後續任用異動保留於本機資料庫。測試涵蓋兩模式每個案件端點的允許與拒絕、管理員撤權、人物切換及衝突；上游有效資格為 fixture 的測試證據與實際 OrgMaster 聯測分別記錄。

2026-12-03 已讀回 OrgMaster 候選 `db/migrations/082_dev070_application_admin_full_compatibility.sql`。權威定義為 `grease-trap.administration.2026-12-03.v1`，profile 為 `grease-trap-full-application-administration`，canonical SHA-256 為 `e3794ad997e3aef8497f9ae77c3f1d48d389dc4bd25ec54e8f054e44b736d785`。082 將通過精確中央定義驗證的 generic App 管理員與原 qualification administrator 合併至 `v_grease_trap_effective_roles_v2`，沿原有效資格 view 提供 v1 的 principal_id、employee_id、assignment_version、valid_until。consumer 在建 session 時核對此四欄與交接版本，平常案件操作使用本地快照。新增的 `read_grease_trap_grant_v2` 供讀回 application_admin 與定義綁定，既有 consumer 使用 v1。082 的撤權快照納入 administrator 狀態，保留與 App 的 Principal 交易鎖。

此核對為 owning source 的靜態契約查核。正式 consumer 全操作證據來自真 App／PG 與代用 v1 有效資格，尚待主控將實際 082、具名中央任用、Portal 交接及 consumer 組合驗證。本機管理員全操作證據來自本 App 的 local_people 精確 App 任用及正常 1071 登入，該任用由本機資料庫管理。來源與中央 catalog 分別記錄，實際部署狀態以各 owner 的發布紀錄為準。

| 修改內容 | 工程入口與行為 |
| --- | --- |
| 前端建置與登入 | 使用 `npm run build:platform` 產生同源頁面與後端。Platform 前端從 `GET /api/auth/session` 取得身分，收到 401 時提供登入入口。書籤保留案件或歷史報告路徑。[前端登入](../../src/ui/auth/platform-auth-provider.tsx) · [服務入口](../../server/main.ts) |
| 交接及撤權 | Portal 啟動 `/api/auth/jenfu-sso/start`，應用透過固定的 `/api/auth/jenfu-sso/callback` 兌換一次性 code。建立 session 時核對 Principal 狀態與 OrgMaster 資格版本。中央撤權與案件操作共用同一 Principal 的交易鎖。[SSO](../../server/auth/sso.ts) · [工作階段](../../server/auth/session.ts) |
| 案件、計算與報告 | `/api/cases` 提供建案、查詢。以群組 ID 定位案件後，`calculate`、`revisions` 與 `reports/export` 各自呼叫既有計算、升版與報告邏輯。保存時核對案件版本，讀取舊報告使用封存快照。DELETE 以目前版本刪除案件及其歷史。[HTTP 操作](../../server/cases/http.ts) · [資料存取](../../server/cases/postgres-case-store.ts) |
| 連線及遷移 | 相同容器映像支援服務及 `migrate` 兩種執行方式。runtime 與 migrator 使用各自的 IAM 身分與資料庫角色。正式設定由部署環境注入；Cookie 簽章金鑰透過 Secret Manager 提供。[連線設定](../../server/db.ts) · [遷移與 checksum](../../server/migrate.ts) |

**第一次發布順序。** Platform 先執行 foundation 016，建立角色與兩個 schema。本應用再用專屬 job 套用 001／002，建立案件、歷史、工作階段及撤權函式。Platform 027 接上 Principal 狀態與全域登出，接著由 OrgMaster 076 發布資格。確認實際 Cloud Run 網址及上述契約後，Platform 才啟用「其他」的入口。各步驟以該專案的發布紀錄及資料庫讀回核對。

**既有正式環境的唯讀前置。** 正常 App 映像追加單一 `inspect` 命令，與服務／`migrate` 分開；不接受任意 SQL、資料庫 URL 或其他目的地。僅在 `GREASE_TRAP_ENVIRONMENT=prod`、既有 `CLOUD_RUN_JOB=grease-trap-prod-migrate` 且非服務程序時開放。連線沿原 Cloud SQL private IAM connector，固定 `jenfu-platform-prod:asia-east1:jenfu-platform-prod-pg / jenfu_prod`、既有 migrator 登入／角色。交易以 `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` 開始，核對資料庫、session_user、current_user、PG17、transaction_read_only；只讀 ledger checksum／prefix、版本化函式存在與 ACL、003 schema metadata，以 ROLLBACK 結束。輸出沒有案件、人員、session 或認證材料；PASS 可含 pending003，不表示已遷移或獲得容量／發布許可。

目前現役舊映像沒有此命令。先經正常 follow-up PR／CI 與 immutable artifact 來源驗證，待既有 release stage 合法更新 job 映像後，才可對同一 job 以 execution args `inspect` 讀前置、以 `migrate` 遷移，再以 `inspect` 核 ledger。不能把只支援 migrate 的舊 job 當唯讀工具，也不能先手改 job 或另借其他 owner 的 probe。正式 runtime／SQL／traffic 階段須等主控整體 QA 閉合與容量 admission；可安全停止的 source／artifact build 階段與正式啟用分開記錄。

**回復與案件保全。** 首次啟用若遇到登入或資格故障，先由 Platform 停用入口，再限制新版服務的直接存取。有已驗證的前一版時，可回復該版流量。保留新版 schema、遷移紀錄與案件，修正後重開入口。使用者仍可從原 Firebase 網址處理舊案。還原演練在隔離資料庫核對案件主檔、歷史快照、遷移 checksum 與角色權限。

<a id="seven-site-capacity"></a>

### 正式發布的連線容量（2026-12-14）

依 Jenfu Platform [DEV-012](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/a5faa93146859700c51a3db2a32470277ca9e3f1/ai-doc/specs/DEV-012-three-system-continuous-release-and-boundary-closure.md) 與 [#304 七站檢查程式](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/a5faa93146859700c51a3db2a32470277ca9e3f1/scripts/lib/dev038-six-system-capacity-admission.mjs)，本站 `grease-trap-prod` 同時只允許一個可連線修訂、最多一個實例、一個 Node 程序共用 **2 條**。上限包含初始化與任何額外 Client，不跨站挪用。七站應用 35、維運 5、保留 30，合計上限 70，資料庫 `max_connections=100`。完整配額表與全站演練由 Platform 主控維護。

切換或回復前，按流量、標籤及未退役修訂盤點，含零流量但可呼叫的版本。維護修訂須證實不連 DB。先讓被替換的可連線修訂退役，再啟用下一版，回復亦同。進入檢查時不得有尚未結束的作業。詳見[本站程式、正式讀回及兩條連線自查](../reports/DEV-038-shared-sso-20261211.md#seven-site-capacity)。六站收據不適用七站。

#### 維護與應用的 HTTP 准入（DEV-038）

本次第 5 代服務已有失敗的零流量維護標籤。只允許在完整分頁、兩次 etag 一致、版本收斂、原 Job 閒置且綁定未變、原版 100% 與舊維護 0% 精確相符時規劃 `replace-hold`。核實舊維護完整無 DB 模板和原生啟動狀態，以當次 etag 在同一請求固定原版 100% 並把 maintenance 標籤轉到唯一新修訂 `grease-trap-prod-hold-65433a78-r2`。禁止重用失敗修訂排空。舊維護須先退役，禁止新舊應用同時可呼叫。

排空前同時要求完整無 DB 模板（無 VPC、環境、掛載及額外程序）、原生 HTTP startupProbe `/healthz` 在 8080 成功（命令固定回 200、ContainerHealthy 成功）、讀回的零流量標籤公開 GET `/maintenance-ready` 精確回 200 和 `holding`。首頁、案件頁、登入頁、案件 API 及摘要、Session、SSO 起點與回呼須回固定維護文字、503、Retry-After 60、Cache-Control no-store，不得設 Cookie 或轉址。兩條健康路徑只在維護容器提供。

候選標籤在切流前、正式網址在切流後均以實際應用入口 `/cases` 驗 200、HTML 標題與掛載點，另驗整合登入模式、匿名 Session 和案件摘要 401、SSO 起點 303 及正式回呼綁定。公開檢查不附憑證、不跟隨轉址。任何預期檢查遇 404、缺證或不符均停止，不以匿名檢查替代登入後權限驗收。見[本次操作與回復](../reports/DEV-038-shared-sso-20261211.md#release-guard)。

#### 先前六站整合時的估算與選項（歷史）

新版服務已限制為一個執行個體，每個執行個體最多兩條資料庫連線。整合時盤點的服務上限為 AI-PDM 8、FMS 8、OrgMaster 6、ProJED 5、Platform 4、新版 2，共 33 條。另計遷移 2、驗證 2、操作 1 與預留 30，常態合計 68。原有發布規則要求峰值小於 70。Platform 若與原版本重疊，上限為 72；OrgMaster 重疊時為 74。歷次四系統容量演練的證據只適用當時的組合。這些數字是發布前的連線上限估算，實際效能仍須驗證。

| 發布方式 | 需要確認與驗證的條件 |
| --- | --- |
| 兩個入口分時短暫維護 | 分別確認 Portal 登入與 OrgMaster 管理可接受的中斷時窗。維護版本須能證明不連資料庫，確認舊 revision 退役後才啟用候選。各自驗證正常入口及可回復版本，再恢復服務。 |
| 共用入口全程可用 | 先定義跨專案的發布時段鎖，讓會新增資料庫連線的發布流程共同預留容量。證明候選、遷移與驗證的實際並行上限，再以相同條件演練。現有各專案的發布鎖只管各自的流程。 |

業主已選定兩個入口分時短暫維護，並同意計算系統與 OrgMaster 透過各自現有的公開 GitHub 倉庫送 PR。每次維護只切換一個入口，確認恢復後才進入另一個入口的維護時窗。舊 Firebase 使用者可持續使用原址。

## 驗收案例

在隔離環境準備兩位有效使用者、一位無資格者，以及含歷史版與報告快照的合成案件。以現有路由、資料介面與端到端流程為基準，資料庫遷移及刪除使用一次性 PostgreSQL，舊版相容案例使用 Firebase Emulator。每項記錄候選版本、使用者資格、正常入口與實際讀回結果。[應用路由](../../src/app-router.tsx) · [案件儲存介面](../../src/infrastructure/data/case-store.ts) · [現有端到端流程](../../tests/e2e/full-workflow.spec.ts)

| 案例 | 通過條件 |
| --- | --- |
| Portal 登入與直接開啟 | 有資格者從 Portal 到案件清單，另從書籤返回指定歷史版報告；每次新建 session 的有效權限解析計數為 1。缺資格、錯誤 callback 或過期／已用 code 均無法取得有效 session。 |
| 直接存取與越權 | 匿名、已撤銷或超出核定範圍者從直連、應用 API、舊 Firebase 用戶端均無法取得公司案件、歷史或快照，也無法寫入。一般清單、讀取、保存及報告操作的上游授權查詢計數為 0。 |
| 日常工作與歷史 | 有權者建立案件、執行雙軌計算、保存後重整，對照相同輸入的既有基準；升版後舊資料唯讀、歷史報告可重新輸出。兩人同時編輯時，過期版次提交遭拒，已保存內容可讀回。有刪除權者刪除隔離案件後，主檔與全部歷史均清除。 |
| 改權與登出 | 正常改權入口依序觀察撤銷完成、發布、重新登入。並行登入與提交均不能使用已撤銷版本；發布失敗、結果未知或事件重送不會復活舊 session。另一位未受影響者可繼續工作。登出後重開原案件須重新取得有效 session。 |
| 新舊並行與回復 | 由兩種入口分別建案並重開，確認兩者各自讀回、無跨庫傳送；以隔離資料執行寫入案例。正式舊站可唯讀核對既有版本。回復限新版入口、服務與流量，已保存的新版案件保全在本應用 schema。 |

產品驗收須涵蓋上表。隔離測試、候選部署、正式啟用及具資格同仁的使用結果分開記錄於 [DEV-038 任務總表](../dev_task.md)。

#### DEV-038 程式更新 eeac6c07

由 planFollowStep 限定現役 65433a78 至 eeac6c07 的單一映像。沿用原維護模板與原唯讀 inspect Job，禁止 bind、migrate，未變更 schema。先核現役與維護回應，排空後取得本次四筆遷移及三個契約的檢查回執，再建立零流量候選。公開檢查成功才可切換，失敗先回無資料庫維護、再回原修訂。沿用每步重新讀取完整版本與 etag 的要求。
