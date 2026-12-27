# DEV 任務總表｜油脂截留器雙軌計算系統

<a id="acceptance-dev-039"></a>

- **DEV-039 · [解除固定相依](specs/SPEC-039-case-acceptance.md#autonomy-p0) · [STG 與 PROD 等效任務](specs/SPEC-039-case-acceptance.md#stg-prod-parity) · [按需驗收](specs/SPEC-039-case-acceptance.md#on-demand-ai)**　[共用案件、報告與登入驗收](specs/SPEC-039-case-acceptance.md)。先驗兩位合格同仁共用與失效權限拒絕。相依及驗收見 [Platform DEV-026](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#owners)。

- DEV-038 預告收起與延期提醒沿用 [#32 發布結果](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/32#issuecomment-7924014948) 的 26d2745e72e8 與相同 Job 摘要。使用 `scheduleReleasePlanner(commit, digest)` 依原流程只核對七筆、不執行遷移。收起只對該次預告生效，不會消除停寫提示。

- [正式七筆基線](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/31#issuecomment-7923147149) 為 f499f505e80d。後續時差修正以 clockReleasePlanner 綁定現役程式與 Job，原步驟排空後只允許 bind、inspect，禁止再次遷移。七筆都符合才可進候選。狀態更新時間容忍裝置慢兩秒，不放寬到期。

- **DEV-038｜發布時保留案件工作**　承接 [JENFU/DEV-025](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/388)。[本站 PR](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/29) 加入狀態、預告、原分頁恢復及案件命令查回。隔離三站由未指派開始，驗證指派後進入、503 保留草稿、單次建案重開、撤權與全域登出後皆拒絕。正式待驗。
  - 沿用 [原站流程](reports/DEV-038-shared-sso-20261211.md)，主控核對共用容量及排程。以合併 SHA 和對應 Linux AMD64 建置收據的 sha256 摘要建立 `dev025Planner(commit, digest)`。原修訂固定 app-4c3f9ab3，原 Job 固定 9ddc4b2e。逐步重讀，禁止保存環境或重送結果不明的操作。
  - 維護排空後 bind 同一映像。只允許 001–004 匹配且僅待 005–007 時遷移。最新 inspect 須七筆相符、無待辦才可 stage、promote、verify。回復只還原流量，保留新表及 Job，先查明未決命令及原版寫入相容性。首輪舊規劃器誤用七筆，已將四筆規則限定歷史映像。發布規劃九項隔離通過，含舊帳本拒絕、排空、切換及回復。
  - 首次升級前原版沒有公告來源。後續發布由原站核對已審合併版本、現役 Job 身分與映像、可用容量和獨佔時段。僅原遷移 Job 單次覆寫參數，預設仍為 inspect。先以 `notice <合併完整SHA> read` 讀回 revision，再以相同前兩參數接 `schedule <revision> <UUIDv4> all <開始> <結束>`。時間用 UTC ISO 毫秒，至少預留一輪前景刷新。延期改用 extend，取消用 `cancel <revision> <原UUID>`。每次核對原站公開狀態，結果不明先 read，禁止盲重送。容器只用 Dockerfile 公開模式，不複製環境檔。

- **2026-12-12 DEV-038 正式登出相容修正已發布**：來源 1d33d08、PR #12、revision grease-trap-prod-logout-1d33d08 承接 100%，兩套 CI 成功。正式登出 303 → session 401；合法 /cases/new 書籤正常 SSO 回返後 session 200。更正：該路徑是建立頁，正式可見清單為空，已保存案件資料讀回仍無樣本；隔離真保存案件及同案書籤已通過，不混稱正式 PASS。發布／範圍更正、封存索引位置與完整 SHA-256 集中於[既有 DEV-038 交接報告](reports/DEV-038-shared-sso-20261211.md#production-logout-20261212)。

- **2026-12-11 DEV-038 共用 SSO 消費端**：當輪 e3ea4fd 與中央隔離 handler 已通過 Portal「其他」原始點擊、session／清單／同一案件／書籤，原始點擊實測 1／1／0，單筆 2023 ms。App 後續讀回上游 SQL／HTTP 為零。正式七天請求樣本為零。配對服務 callback 14870、fixture 與證據見 [交接紀錄](reports/DEV-038-shared-sso-20261211.md)；換碼前撤回與雙來源自然到期的活碼摘要比較已通過；其他 App（FMS）自然到期時油脂活碼仍可回原案亦已通過；零資格自然到期拒絕及原生恢復、無資格初始入口不發碼亦已通過；合成 provider 停用拒絕／恢復已通過；中央人員管理停用證據另列未驗。隔離route A/B兩組舊各0/3（觀察截止）、新各3/3，點擊至案件可用中位數3.129／2.851秒；另留舊產品token自然逾時一筆，不作正式速度結論。

- **2026-12-07 DEV-038 舊日常 JSON 相容匯入**：正常 local:import-json 預設dryrun／明確apply綁來源SHA；local003前向兼容舊號、不改001。完整raw/provenance與schema1.0簽發快照/原hash保留，readonly preview不冒原PDF或export時間。真來源33cases/9reports唯讀驗證與22focused、disposable native3項已PASS；daily dryrun33/9寫入0，實際apply與UI讀回尚待候選CI/主控順序，未當完成。

- **2026-12-07 DEV-038 日常既存 schema 採納**：新增 local:prepare -- --adopt-existing，僅本機且需原 SQL/source hash與disposable PG catalog基準完全相符，才記 adopted-existing/ADOPT_EXISTING 後續走原 forward migration。保留原資料，正式流程拒絕此選項；focused unit/native各3項、typecheck/lint已通過，PR/CI待核。

- **2026-12-07 DEV-021 啟動模式對齊**：`dev:local -- solo|joint` 轉接既有 local:host；無參數保留舊入口。CLI 聚焦驗證用 `npm run verify:dev-local`，未啟動 runtime／DB 或發布；操作與私人設定見 README 的 DEV-021 段落。

文件狀態：`DEV-037 原選值依據修改及本輪報告 A／B 對照表與美化預覽工具列已部署正式 Hosting；資產／路由 smoke 通過，指定案件 ID 在正式站不存在，因此資料載入後的報告 UI QC 待有效案件；DEV-036 用餐區面積雙欄與選擇性同步已實作／本次 UI QC 待補；DEV-035 查表說明整合覆蓋視窗已實作／本次 UI QC 待補；DEV-034 用水量參考表入口整合已實作／本次 UI QC 待補；DEV-033 雙算法輸入逐列比較已完成本機 UI 驗證；DEV-032 查表值預填已實作；DEV-031 本機啟動重用與埠衝突復原已完成；DEV-030 已部署`

版本：`5.74`

最後更新：`2026-11-30`

## 總任務清單

- ◐ DEV-038 [交付點] [正式登出／合法書籤通過；正式已保存案件無樣本] 油脂截留器計算系統接入 Jenfu Platform
  - **2026-12-14 · [本站維護與回復工具](reports/DEV-038-shared-sso-20261211.md#release-guard)**　產品 65433a78 映像不變。初版維護標籤公開健康檢查 404，原版仍 100%。雙路徑修復已隔離驗證，待主控安排替換 0% 標籤、正式遷移及切流。
  - **2026-12-14 · [003、004 與舊版回復](reports/DEV-038-shared-sso-20261211.md#upgrade-rollback-1214)**　PG17 隔離升級與回復讀取通過。修正非本機入口接受無期限整合 Session 的缺口。現役 Job 尚無 inspect，正式尚未變更。
  - **2026-12-14 · 七站容量**　[本站配額](specs/SPEC-004-jenfu-platform-onboarding.md#seven-site-capacity)與[正式讀回、隔離自查](reports/DEV-038-shared-sso-20261211.md#seven-site-capacity)。現役一個可連線修訂、實例上限 1，正式來源及候選 runtime 池上限均為 2。隔離 PG 峰值 2，排隊、回滾、歸還通過。七站整體驗收由 Platform 主控彙整。
  - **2026-12-13～14 · P1**　[新版案件入口與登入後讀取](specs/SPEC-004-jenfu-platform-onboarding.md#cases-login-health) · [草稿 #14](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/14)。有資格同仁共用、無資格及撤權拒讀均符合預期。[隔離耐久與權限對照](reports/DEV-038-shared-sso-20261211.md#cases-health-20261213)記錄 6 小時含收尾共 1,567 次操作無錯，已清理。原啟動器記失敗，末次資料比對未執行。原五連線測具十人補驗 10/10，歷史十倍混合旅程書籤 p95 首批 +14.4%、補驗 −1.4%。正式已保存案件仍缺樣，待主控審查，未發布。
  - **2026-12-12 發布與範圍校正**：1d33d08 已正式承接 100%，登出／登入回返通過；/cases/new 不計作保存案件資料，隔離真案件 PASS 保留。唯一發布結果、收據位置與 SHA-256 見[共用 SSO 交接結論](reports/DEV-038-shared-sso-20261211.md#production-logout-20261212)。
  - **2026-12-04 發布前置 follow-up**：PR #5 已正常合併，使用者解除發布限制但正式啟用仍等主控整體 QA 閉合。fresh 既有 CLI 證明正式 service／revision／digest／migration job 未漂移，ADC invalid_rapt 的原失敗保留，不混為 CLI 失效。現役映像只支援 migrate，不能作唯讀診斷；本 follow-up 在正常 artifact 加入綁既有 job／IAM login／資料庫、明確 READ ONLY 及 metadata-only 輸出的 inspect，保留 migrate／serve 行為。容量 qualification 已由原執行器驗 checksum／結構及168小時期限，仍需本次新映像綁定與 fresh shape admission；未重跑演練、未把舊 benchmark 當本次完整 admission。source／CI 與正式執行證據分開，步驟見 SPEC-004。
  - **2026-12-04 舊交接因果補驗通過**：受測 HEAD `5239edb6`，兩份交接各自正常建立獨立合成 Portal session；Platform 唯讀 ledger 與來源 session 證明兩者同時 active、未消耗、未撤銷、來源互異，正常交換正控制使用第三個 context。Org 正常撤回及恢復均 ACK／pending0，第一份在撤回後、第二份在恢復後取得實際交換400，距各自精確到期尚餘44.994／33.012秒；舊 session、案件 GET、有效 CAS 寫入均401，恢復後新登入讀／保存／讀成功。沿用原案181值與歷史，未另建案件，observer 17項皆通過並正常登出、exit0。產品及 DB coverage hash 前後相同。私有 `synthetic-r2-causality-completed-20261204.json` 串接三 owner 原始收據；提前檢查完成結果的工具首敗保留，讀回成功後只重送完成訊號，未重送業務寫入。原同 source session 導致第一份 code 被取代的因果缺口與收據保留，不能回填原輪通過。
  - **2026-12-04 中央合成 HTTP 基準**：原 PR #5 的正常 Portal PKCE／HTTP 已用 Org 正常授予的合成人物完成新建、計算保存報告、封存、重算新版本與歷史報告讀回。五段操作共本地 SQL 184、上游 SQL／HTTP 0，窗前後相同 worker 的正常登入正控制各為有效資格1／auth-state1／成功交換1；DB helper／trigger 來源 hash 前後相同。原生產品未變。另行追加的 PG runtime 統計窗在 before 讀到 track_functions=none，保留首敗且未執行其業務段，不記為 nested 統計通過。後續撤回／恢復已由 Org 唯一 writer 正常完成，因果補驗見本節最新結果；工具補上舊 session 案件 GET 401 及明示既有成功 fixture 的分段載入，避免因工具補檢而改寫原案或混用來源。
  - **2026-12-04 後端完整案例準備**：原 PR #5 的 task-only observer 增加明確新案件模式、正常 API 建案與歷史封存，以及兩份獨立舊交接的撤回後／恢復後拒絕探測。建案先保留唯一 title 意圖，未知結果不可自動重送；不覆寫舊 fixture。中央合成 HTTP、真人 Google、報告保存與 PDF 實際另存分開記錄，預設 browser print 不以 download event 作判準。產品與 PDF 程式未改，既有真人 Google session／assignment 14、案件報告持久讀回及登入 1／1／1 的私有證據按未變產品來源保留。此為工具準備時點；後續完整合成 grant／revoke／restore 與歷史鏈結果見本節最新紀錄，任用只由 Org writer 操作；先驗工具靜態檢查與 IPC 起始／未 arm 拒絕，不記成中央整合通過。步驟見 SPEC-004 開發交接。
  - **真整合窗口準備**：新增 task-only scripts/dev021-query-trace.mjs、dev021-bind-observer-trace.mjs、dev021-grease-coverage.mjs 與 dev021-grease-observer.mjs。已完成 lint、真 pg.Client.query／fetch 正向攔截及參數去秘密、metadata不誤算有效資格reader、IPC ready/finish乾跑。原產品與單機證據沿 f7d15ea 重用。主控開油脂窗口前由既有 controller 冷啟整合實例載入私有綁定的 preload，observer核對實際worker PID及目前hash，正常登入要量得有效資格1、auth-state1、token交換1；一般操作量得本地SQL且上游HTTP／SQL0才通過。source-coverage.json保留產品呼叫圖與實際4個油脂函式／3個自訂trigger hash，本輪皆無巢狀上游參照或動態SQL，track_functions為none，未改PG統計設定。計數結論需與source／DB helper覆蓋及正向control一起使用。Cookie與舊code限observer記憶體，個別收據按runId保留於私有目錄。共同任用等待中央依序開窗，尚未把準備證據記為真中央撤權通過。
  - **主控整合候選續點（2026-12-03）**：Platform owner 已補齊既有 auth-state reader，油脂 runtime 實際呼叫及 EXECUTE 查核通過，私有 manifest 已刷新。整合候選正常啟動，原生 start 依 grease-trap client、精確 callback、S256 PKCE 導向指定 Portal，匿名案件／session 及跨模式 token 均401，整合入口的單機登入路由404。私有 integrated-preflight.json 保留精確入口與結果。讀回時 Portal base URL／launch／authorization-ready 已設定，caller 檔案尚無本 client 摘要，有效油脂資格仍空，待中央統一登錄及發布後驗實際交接、跨模式讀回與撤權。兩個候選 runtime 暫留供主控接續，使用者原入口與其資料保留。
  - **主控隔離組合前提（2026-12-03）**：已在主控指定的 disposable PG 核對本 App schema、001～003 checksum ledger，並沿正常 local:prepare 套用 local/002。專用測試登入角色只繼承本 App runtime、具指定庫 CONNECT，無資料庫管理能力。OrgMaster contract 僅讀取。本 App 單機啟動及正常案件操作已通過；中央 auth-state reader 前提缺漏已交主控沿原027契約處理。
  - **兩模式私有交接**：本工作樹 output/local-data/dev021-combination（已忽略版控）內的 manifest.json 提供兩模式環境檔、入口、callback、caller摘要及前提查核結果。主控可依 environmentFile 注入環境後執行 npm run local:host，整合加 -- --integrated。已安裝資料服務1.0.1並記錄封裝hash，採 external 模式登記與釋放需求，PG啟停由其原owner管理。私有環境檔及測試收據供主控本機交接使用。
  - **實際候選單機驗證**：從正常 UI 建案、計算與預覽，以受保護命令保存報告及歷史版，再由本 App 管理員更新下一版、保存並重整案件與歷史報告。稽核可區分工程師、管理員及單機來源，別 App 管理員直接讀取403，瀏覽器外部請求0。完整收據 central-standalone.json 保存在上述本機私有交接目錄。主控候選單機 runtime 暫留供組合交接，使用者的原本機入口與獨立資料保留。
  - **中央接續與公開收據限制**：需中央依原流程發布本 App 一般資格與精確 App 管理員資格，完成既有 auth-state reader、caller與callback登錄後，再驗實際 Portal交接、跨模式讀回及撤權。精確測試人物、入口及案件路由由 owner 聊天與私有manifest交接。自動審核拒絕將含案件識別、資料庫資訊與操作者稽核的新增收據公開外傳，原始證據保留本機，PR記錄去識別驗證結論。
  - **2026-12-03 App 管理員全權新規格**：依使用者「正式與本機 App 管理員都具全部權限」，取代本節歷史 admin-only 拒絕標準。正式沿原 v1 資格投影與 session／guard，需 OrgMaster 將精確本 App 的 application_system_admin 納入有效投影並綁定中央定義。單機以 administrator_application_id 精確匹配 grease-trap，伺服器推導完整能力。新增 ledger 追蹤的 local/002 前向遷移，既有管理員取得明示 App 任用，後續人工異動不因重跑 prepare 而恢復。無資格者、別 App 管理員及僅平台超管保留負向。兩模式完整 API 迴歸通過，包含清單、建案、明細、計算、預覽／匯出、存版、歷史與歷史報告、刪除，以及衝突／撤權。現有 1071 本機庫已套用此 local migration，來源維持同一 PR #5。正式資料與任用未由本任務變更，實際 owner 組合仍由主控驗收。
  - **中央定義對應查核**：已讀回 OrgMaster 候選 082 與 DEV-070。定義 `grease-trap.administration.2026-12-03.v1`、profile `grease-trap-full-application-administration`、canonical SHA-256 `e3794ad997e3aef8497f9ae77c3f1d48d389dc4bd25ec54e8f054e44b736d785`。082 合併原 qualification administrator 與經中央定義驗證的 generic App 管理員至有效資格 view，原 v1 四欄函式與 consumer 的 Principal／Employee／assignmentVersion／有效期檢查相符，撤權快照涵蓋 admin 移除。082 另有定義可讀回的 additive v2，consumer 沿既有 v1。正式路徑目前的測試為真 App／PG＋代用 v1 投影，中央 082 原生資料／交接／撤權聯測由主控接續；本機證據由 local_people 精確本 App 任用及 1071 正常登入取得。完整對應見 SPEC-004。
  - **2026-12-03 直接啟動補正**：使用者在本工作樹執行 local:host，因缺少 .grease-local.env 而中止。已建立工作樹私人綁定與新的空白 grease_local_worktree 案件庫，使用已安裝的 owner 候選資料服務，PG 私有資料位於使用者 LocalAppData/JenfuLocal/grease-1857-postgres（Git 外），安裝套件與 binding 位於本工作樹 output/local-data（已忽略版控）。舊封裝缺少 owner 最新程序指紋修正，更新安裝版後 local:prepare 成功。未額外注入環境變數的 npm run local:host 已啟動 1071，真實無視窗瀏覽器登入／重整／原生登出通過。保留 App PID 33336／PG PID 3280、port 63877 供本機使用；該工作樹的綁定與資料需持續保留。啟動器補上缺設定時的建置前檢查與就緒後明確 Local URL 輸出。typecheck、lint 通過。此私人空白案件庫為本工作樹單機操作用，中央組合驗收另依主控 binding。
  - **DEV-021 本機介面交接（2026-12-03）**：新版建議單機 `http://127.0.0.1:1071`、整合 `http://127.0.0.1:1070`。Platform「其他」用整合 origin；唯一日常 callback 為 `http://127.0.0.1:1070/api/auth/jenfu-sso/callback`，client_id 為 `grease-trap`。書籤由 App 的 `/api/auth/jenfu-sso/start?returnTo=...` 起始。單機不用 callback。舊版沿用 dev:local / Firebase 1060～1065，1068 為 preview。
  - 兩模式需連到**同一個本機 PostgreSQL database**（`grease_trap_core` 案件、不可變版次及 session；無獨立附件庫）。整合需同庫可呼叫 `platform_contract.read_grease_trap_principal_auth_state_v1(text)`、`orgmaster_contract.read_grease_trap_grant_v1(text,text)`，發布者在同交易中先呼叫 `grease_trap_contract.invalidate_principal_sessions_v1(text)`。單機不讀中央 schema。請 Platform 提供本機 v5 token endpoint 適用的服務身分驗證設定、可接受的 Google 與中央測試 identityIssuer、共用資料服務綁定。現有正式交換用 metadata service，不能作為本機依賴。
  - **本機候選交付**：工作樹 `C:/Users/user/.codex/worktrees/1857/Grease-Trap-Design-System`、分支 `codex/dev038-local-host`，基底為遠端預設分支 `codex/firebase-refactor@7811fe8`（與原 DEV-038 候選 `4bc72d7` 內容一致）。新增 `local:prepare`、`local:host`、`local:host -- --integrated`，單機啟動與業務請求均不讀相鄰 Platform checkout。外部管理 PG 可直接綁定；共用資料服務透過本 App 已安裝的 CLI acquire/release，包含工作樹、模式、origin 及原 lease。
  - **2026-12-03 自查**：63 項 unit、8 項 PostgreSQL／HTTP／無視窗 Chromium 測試通過，lint、typecheck、build:platform、diff check 通過。單機建案計算、存版、整合讀回歷史報告、人物切換、直接 API 的 admin-only 拒絕、中央撤權鎖及本機任用異動撤 session 已驗。上游契約由隔離 fixture 提供，整合產品瀏覽器測試沿原 v5 fixture。中央 v1 的 exact issuer/source/audience、有效期間與非整合入口拒絕由 unit 驗證。原始登入表單曾因 no-referrer 送出 Origin null 而遭 403，已改 same-origin 並以原生登入／登出表單重驗。
  - **正常入口與資料服務證據**：`output/dev038-local-host/normal-entry.json`、`integration.json`、`unit.json`。從正常啟動模組建立兩個自有實例（15772／15773），封裝後的資料服務套件安裝於本工作樹 tmp；同時持有兩筆需求，驗登入重整登出、先停一個後另一個仍可寫入、全停重開讀回案件，最後 demands 為空。測試資料庫 `grease_local_dev038`，叢集 `tmp/dev038-pg/data`、127.0.0.1:55479，僅本任務隔離資料。所有 App 測試 listener 已結束，PG 收尾停庫後保留供主控重現，跨專案聯測完成後可清除該 tmp 目錄。
  - **格式檢查**：Windows 原生 `npm run format:check` 因基底 CRLF 對 Prettier 預設 LF 有 71 檔差異。使用同一規則加 `--end-of-line auto` 檢查全部 src/server/scripts/tests 與根設定通過。未批次重排原檔；Linux PR CI 另驗原命令。
  - **中央配合與未驗**：Portal 登錄本節 origin／callback，依定稿 `contracts/local-host-handoff/v1` 向此 client 提供專用 local token（Portal 只存雜湊），整合 Google 與 central-test 均以該 caller 一次交換；產品 v5 與本機 v1 分別驗各自 issuer。需安裝候選資料服務套件、準備共用 database 的 001～003 及中央資格契約／具名測試人員。主控實際 Portal→App、OrgMaster 撤資格→App、Google 真實非正式登入、managed PG 與全套共存尚待主控隔離驗收。保留草稿 PR，合併及正式發布待主控確認。
  - **原生撤權 exact contract**：沿 `db/migrations/002_platform_sessions.sql` 的 `SELECT grease_trap_contract.invalidate_principal_sessions_v1($1::text)`，參數是中央 `principalId`，回傳 PostgreSQL integer，值為該次刪除的 App session 數量（0 也是有效確認）。caller 是同一 database 的 `jenfu_orgmaster_migrator` 或 `jenfu_platform_migrator`，EXECUTE 明示授予，PUBLIC 已 REVOKE，schema USAGE 由 foundation 授予。此 SQL 無 HTTP caller／header，驗證由 PostgreSQL role 執行。publisher 必須在自己的同一交易先呼叫該函式，再更新可讀任用／auth-state，最後 COMMIT；任一失敗須 ROLLBACK。函式以 `hashtextextended('grease-trap:principal:' || principalId,0)` 的 exclusive advisory xact lock 與 App 讀寫、建立階段的 shared lock 互斥。App 成功寫入交易持鎖到 COMMIT。最小 local integrated 接法是共用 database、保留上述角色與 schema 權限、OrgMaster owner 沿原資格發布器呼叫。Publisher 應保留原交易結果及 commit 的既有 receipt，App 不另造事件版本。真 owner 聯測需發布者核對該回傳值／commit，再以原 App session 驗保存 401、新登入依新 grantVersion 核對。此輪撤權測試為真 App／真 PG 加 fixture publisher，尚無實際 OrgMaster 候選組合證據。
  - **遠端交付阻塞**：本機實作 commit `342d2ae`、撤權交接 commit `a4874a9`。自動審核兩次拒絕 push，第二次已核對既有公開目的地 `jedchang0308-jenfu/Grease-Trap-Design-System` 並檢查候選未含認證材料，理由仍為需要明確允許將本次新增原始碼／文件公開上傳。候選尚未 push，PR／CI 尚未建立或執行。主控可直接唯讀此分支組合隔離驗收，遠端交付須取得上述公開目的地確認。所有測試 listener 與 55479 PG 已停止，PG 資料保留在本工作樹 tmp 供重現。
  - **公開目的地確認後續**：使用者已於主控聊天 `01a23aea-d895-7773-8b1f-936664ce4886` 明確答覆「允許推送並建立 PR」，授權本次候選程式與文件上傳至既有公開倉庫 `jedchang0308-jenfu/Grease-Trap-Design-System`。重新核對候選未含憑證材料，唯一 workflow 為 PR／手動觸發的候選檢查，僅測試與建置。沿原分支續辦，PR 保留待主控隔離聯測後決定合併。
  - **PR 與 CI**：[草稿 PR #5](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/5) 已建立，base 為 `codex/firebase-refactor`。head `107e7a9` 的 [candidate CI](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/actions/runs/47073369835) 成功，含 Linux 原生格式檢查與 PG17／無視窗瀏覽器案例。GitHub branch protection 查詢回覆 Branch not protected，repository rulesets 為空，未設定 required checks。保持草稿待主控聯測。
  - **供 OrgMaster 076 的本機初始化**：從本 owner 工作樹設 `DATABASE_URL=postgresql://<bootstrap-user>@127.0.0.1:<port>/<database>`，執行 `npm run local:prepare`。database 由主控預先建立並啟動，名稱沿本入口的 `grease_*` 或 `jenfu_local_*`，bootstrap-user 需具備建立角色／schema 及 SET ROLE 能力（隔離環境可用其 postgres 管理者）。外部管理 PG 無須 DATA_BINDING；若已設定 binding 則沿本 App 已安裝 CLI 登記／釋放 prepare lease。程式先建立 `jenfu_grease_trap_migrator`、`jenfu_grease_trap_runtime`、`jenfu_platform_migrator`、`jenfu_orgmaster_migrator` 四個 NOLOGIN 角色，再建立／使用 `grease_trap_core`、`grease_trap_contract`，以油脂 migrator 套用 checksum ledger 管理的 001～003 及本機測試名單。002 明示授予 Platform／OrgMaster migrator 原生撤權函式 EXECUTE，foundation 授予其 schema USAGE。完成後由 OrgMaster owner 執行自己的 076；076 本身授予油脂 runtime `orgmaster_contract` schema USAGE 及 `read_grease_trap_grant_v1(text,text)` EXECUTE。本命令不執行其他 owner migration，不複製日常資料，既有角色採 IF NOT EXISTS 沿用。
  - 目標：同仁從 Portal 進入本系統，依授權處理案件與報告。
  - 規格：[SPEC-004 接入流程、責任與驗收](specs/SPEC-004-jenfu-platform-onboarding.md)。
  - 隔離驗證：Portal「其他」入口、SSO 交接、建案與重載、OrgMaster 撤權及全域登出聯測共 5 項通過。舊 Firebase 版在模擬器的桌機、平板與手機流程均通過。另以合成案件完成 PostgreSQL 備份還原，核對主檔、歷史快照、遷移雜湊與權限後重跑遷移成功。
  - 正式進度：Platform [PR #257](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/257) 已合併。應用映像由 `e3ea4fd` 建置。私人服務首次部署時已核對案件頁 HTML、匿名拒絕、SSO 開始路由及報告靜態資源。現行 revision 為 `grease-trap-prod-00002-5v6`，沿用同一 digest，服務與 revision 均限制為一個執行個體、最多兩條資料庫連線。前一 revision 已退役。舊 Firebase 站的案件頁仍可開啟。
  - 發布授權與來源：業主已同意計算系統、OrgMaster 沿用公開倉庫送 PR，Portal 登入與 OrgMaster 資格管理分時短暫維護，以及建立、使用並刪除同規格的短期私網測試資料庫（非正式專案，最多三小時、US$2 作業預算）。計算系統 [PR #2](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/2) 已合併至既有預設分支，Linux／PG17／瀏覽器 CI 通過。OrgMaster [PR #293](https://github.com/jedchang0308-jenfu/OrgMaster/pull/293) 已合併，required CI 通過。Platform [PR #258](https://github.com/jedchang0308-jenfu/Jenfu-Platform/pull/258) 為接續的入口啟用、維護與容量來源。
  - 下一步：依既有 OrgMaster 管理流程授予測試同仁本應用資格，從 Portal「其他」啟動新版，完成具資格帳號的正式建案、保存重載與報告操作驗收。隔離環境的跨系統案例已通過，實際人員資格尚未由本任務授予。
  - 計入交付：是；以正式入口及新舊版並行驗收結果認列。
  - 2026-12-01 正式結果：六系統 38 條需求的兩輪 40 分鐘容量演練通過，每輪 25,468 次請求、零逾時／查詢錯誤。臨時私網 PostgreSQL 與映像讀取權限均已清除。Platform foundation 016、本應用 001／002、Platform 027 與 OrgMaster 076 已套用成功；本應用遷移雜湊及權限另以唯讀交易核對通過。新版已可載入登入頁，匿名案件與工作階段 API 回傳 401，舊 Firebase 入口仍可開啟。
  - OrgMaster 發布：正常 workflow [46494989215](https://github.com/jedchang0308-jenfu/OrgMaster/actions/runs/46494989215) 成功，正式 revision `orgmaster-prod-50789d4af12d`，100% 流量且無候選標籤；ledger 73、applied 1、replayed 72，canonical 與未登入／撤權拒絕檢查通過。實際人員資格仍由既有管理流程授予。
  - Portal 發布：R3 候選檢查因維護版本與原業務版本的基準比對錯誤而失敗，已依封存原設定恢復入口。修正後以實際回復證據獨立驗證 62 項通過，再經正常 R4 [workflow 46509233930](https://github.com/jedchang0308-jenfu/Jenfu-Platform/actions/runs/46509233930) 正式發布成功。revision `jenfu-platform-prod-0e1010f55b1c` 承接 100% 流量、無候選標籤，control 與 terminal 均為 FINALIZED／RELEASED，72 個舊資料庫版本已退役。「其他」入口設定為 active／launch／v5／authorization_ready。正式首頁與登入模式 200，匿名啟動 401。

- ◐ DEV-037 [開發點] [報告對照表與緊湊預覽工具列已部署／正式資產 smoke 通過／資料載入 UI QC 待有效案件] [P2] [本輪可執行] 雙算法選值依據統一呈現
  - 摘要：算法 A、B 的選值依據同區對照；報告第 2 章沿用輸入設定頁的雙欄比較表，從已保存快照呈現欄位及採用值，預覽頁將標題、設定與操作整合為緊湊工具列。
  - 來源 ID：使用者指出 A、B 選值依據位於不同位置造成邏輯不一致，並要求依共同版型修改。
  - 父任務：DEV-036
  - 下一步：如需資料載入後的正式報告 UI QC，請提供正式 Firebase 專案中可讀的測試案件 ID；本次使用的案件 ID 在正式站不存在，未查閱其他案件或寫入資料。
  - 證據：本輪 source commit `3ef2b9d` 已部署至 `jenfu-grease-trap-calculator` Hosting（2026-10-07 live channel release）。部署範圍僅 Hosting，未部署 Rules、未寫入正式案件。正式首頁與 `/cases/01d94ca5-5431-4ae1-bf0e-03482b718610/report` 均 HTTP 200；線上 JS `index-BwLi2miJ.js` 與 CSS `index-BnkbXJrt.css` SHA-256 均與本機 `dist` 相同；JS 含報告比較表內容，CSS 含緊湊工具列選擇器。指定案件在 production 回報「找不到這筆共享案件」，所以未能檢視資料載入後的報告；隔離版面檢視仍確認桌機卡片 75px、390px 185px 且無水平溢出。`npm run typecheck`、修改檔 ESLint／Prettier、161 modules build、`git diff --check` 通過；build 有 Vite config 相容性及 bundle 大小警告。未執行測試套件。回復參照：已確認部署的 commit `e6b96e3`。
  - 計入交付：否

- ◐ DEV-036 [開發點] [實作完成／本次 UI QC 待補] [P2] [本輪可執行] 雙算法比較列呈現面積同步選項
  - 摘要：用餐區面積分為算法 A、B 兩個輸入欄，預設勾選同步且可取消；其他欄位維持獨立，差異與查表說明放在問號內，不另顯示不同步標籤或欄位下方提示。
  - 來源 ID：使用者先要求相關欄位不同步標示，後續明確指定用餐區面積改成兩欄並可選擇同步，預設勾選
  - 父任務：DEV-033
  - 下一步：對 T01／T03／T05 及 390px 窄版做唯讀 UI QC，確認差異可由問號說明辨識、版面無溢出且輸入值行為不變。
  - 證據：source-level review；`git diff --check` 通過。未執行測試套件、build 或 UI QC。
  - 計入交付：否

- ◐ DEV-035 [開發點] [實作完成／本次 UI QC 待補] [P2] [本輪可執行] 工作台所有查表參數改用覆蓋視窗
  - 摘要：說明與查表整合在同一欄位問號彈窗；有查表的問號以實心深色呈現，純說明使用淡色外框，兩者尺寸與位置一致。算法 A 安全係數類別及 exact k 說明均可直接對照 A／B／C 餐飲形式；算法 B 用水量及每日 t 表標明本案採用的方法。
  - 來源 ID：使用者要求「依據此查表的設計邏輯，將每個需要查表的選項都將上彈窗」並確認「都依此改成彈窗」；另要求安全係數 A／B／C 顯示對應餐飲形式
  - 父任務：DEV-034
  - 規格：SPEC-002 §6；不改公式、來源資料與案件契約。
  - 驗收：算法 A q、密度／翻桌率及 k；算法 B Wm′／Wm、k 及每日 t；單算法與雙算法表單均在對應問號內顯示欄位說明及查表 modal。問號同尺寸、同位置，查表欄位為深色實心，純說明為淡色外框。安全係數表列出 A／B／C 餐飲形式、exact k 範圍及來源；可用關閉鈕、遮罩或 Esc 關閉；手機表格不造成頁面水平溢出。
  - 下一步：複驗 T01／T03／T05 雙算法與單算法工作台，確認兩種問號樣式、表格內容、目前選用提示、關閉方式及手機版面。
  - 計入交付：否

- ◐ DEV-034 [開發點] [入口整合實作完成／本次 UI QC 待補] [P2] [本輪可執行] 比較列覆蓋視窗顯示算法 A／B 用水量參考表
  - 摘要：算法 A 的 q 範圍表與算法 B 的 Wm′／Wm 來源值表，從比較列對應欄位的問號開啟；說明文字與參考表同窗顯示。
  - 來源 ID：使用者要求「將各自的用水量參考表作成展開放在這邊」，續指「這些表改成覆蓋式的」
  - 父任務：DEV-033
  - 規格：SPEC-002 §6；不改變公式、參數資料或案件契約。
  - 驗收：T01 顯示 A q 與 B Wm′ 表；T03 顯示 A q 與 B Wm 表；T05 的 B 表同時顯示 Wm′／Wm；同尺寸問號開啟說明與查表彈窗，且比較列高度不變；可用關閉鈕、遮罩或 Esc 關閉；窄版不造成頁面水平溢出；單算法 q 參考表仍可用。
  - 下一步：補驗 T03／T05 的實際查表內容與目前選用餐飲類別。
  - 計入交付：否

- ✓ DEV-033 [開發點] [本機 UI 驗證完成] [P2] [本機已驗證] 工作台雙算法輸入逐列比較
  - 摘要：雙算法案件改用共同比較表，讓對應欄位與算法 A／B 輸入值同列呈現；單算法沿用原表單。
  - 來源 ID：使用者要求「把相同屬性的東西盡量擺在同一行上，呈現方式也盡量一致，方便比較」並明確要求「做一個commit後開始執行」
  - 父任務：DEV-021
  - 規格：SPEC-002 §6；不改變公式或案件資料契約。
  - 驗收：雙算法欄位按任務呈現且對應項目同列；期間與單位差異清楚標示；方法不使用的欄位標示原因；共用用餐區面積僅可編輯一次並同步兩軌；B 的查表 t 仍可編輯並保留覆寫行為；窄版依欄位順序顯示算法 A、B。
  - 下一步：無；T01／T03／T05 的桌機與 T01 390px 窄版已驗證，未操作既有案件或執行計算。
  - 證據：`npm run typecheck`、受影響檔案 ESLint、Prettier、`npm run build`、`git diff --check`；隔離 demo Emulator UI smoke：T01 查表 t=720，編輯為 900 後切換餐飲類型仍保留 900；T03 只顯示一個共用面積欄位；T01 手機版 document width=390 且無 page error；T01／T03／T05 桌機畫面無 page error。暫存 Emulator 已停止，測試案件隨記憶體資料消失；未執行計算或測試套件。
  - 計入交付：否

- ◇ DEV-032 [開發點] [實作完成／待 UI 驗證] [P2] [本機未驗證] 算法 B t 預填適用查表值且可編輯
  - 摘要：每日廚房使用時間 t 依計算任務與餐飲類型預填適用來源表值；使用者可編輯，手動值保留為案件覆寫。
  - 來源 ID：使用者要求「系統改成會填入查表的帶入值，使用者可以再編輯」
  - 父任務：DEV-021
  - 規格：SPEC-001 §4.1、SPEC-002 §6；不變更工程公式。
  - 驗收：依任務帶入 A-37 或 A-34～A-36；T05 只在兩來源值一致時共用預填；餐飲類型切換時更新尚未手動修改的查表值；使用者編輯值可覆寫並保存；原查表值不保存成覆寫。
  - 下一步：待瀏覽器 UI 可用後，唯讀確認初始帶入值、餐飲類型切換、手動修改及計算效果。
  - 證據：source-level data flow review、`git diff --check` 通過。未執行測試套件、typecheck、build 或 UI 驗收；browser automation 啟動因 Windows error 5 退出，未操作既有案件分頁或寫入案件資料。
  - 計入交付：否

- ✓ DEV-031 [開發點] [完成] [P2] [本機完成] 重複執行 dev:local 時重用同專案 runtime
  - 摘要：辨認同專案 Emulator Hub 並重用服務；Emulator 預設埠被占用時尋找可用替代埠；Vite `3100` 無法辨認歸屬時保留原程序並列出 PID／程序名稱。
  - 來源 ID：使用者要求「請修復」本機 dev:local 的 Firebase port collision
  - 父任務：DEV-021
  - 證據：PowerShell AST、`git diff --check`、同專案 Hub／Auth／Firestore／Vite reuse smoke、Firestore `8080` 與 Emulator UI `4000` 外部占用下的 `dev:local` 啟動與重用 smoke；HTTP `/cases` 回應 200、Hub 回報 Firestore `8081`。外部 PID 保留；目前 runtime 依使用者「開始執行」要求維持運作，清理 owner 為本任務；未執行測試套件
  - 計入交付：否

- ◇ DEV-030 [開發點] [驗證中] [P2] [沿用既有 production 授權] 全系統「算法依據」用語統一
  - 摘要：報告、計算狀態、參數標籤、工作台提示及有效規格，將原「計算依據」統一為「算法依據」；不改變計算與資料契約。
  - 來源 ID：使用者要求「改成『算法依據』，其他地方比照辦理」
  - 父任務：DEV-028
  - 下一步：若需視覺截圖驗收，待 browser automation 可用後，對報告 route 做唯讀 hard-reload 確認。
  - 證據：commit `5a9ad5c`、format、typecheck、targeted lint、160 modules build、Hosting deploy；production root／report／rules route HTTP 200，bundle `/assets/index-BYQ8Msmu.js` 含「算法依據」且不含舊用語。UI screenshot 未驗證：CUA Node process 連續兩次意外退出；未操作使用者分頁、未寫入 production 資料；unit tests 未執行。
  - 計入交付：否

- ✓ DEV-029 [交付點] [完成] [P1] [已發版] 案件歷史版本保留與唯讀查看
  - 摘要：建立新版本前保留舊版，提供同案版本紀錄與唯讀查看；刪除涵蓋全部版本，歷史報告可依目前版型標示後重新輸出。
  - 來源 ID：使用者要求「我要可以看歷史版本，請寫開發文件」
  - 下一步：無；後續涉及歷史資料契約、Rules 或報告 renderer 的變更，沿用本次 production feature smoke 並重新執行清理確認。
  - 證據：ADR-012、SPEC-003、QA-002、commit `2e1d261`、Rules／Hosting deploy、51 unit、7 Firestore integration、3 viewport Playwright E2E、lint、format、typecheck、build、static production smoke、production Auth／Firestore read-only smoke、一次性授權 production fixture 完整 history smoke 與清理證據
  - 計入交付：是

- ✓ DEV-028 [開發點] [完成] [P2] [本機完成] 報告計算任務與參考計算視覺分層
  - 摘要：報告預設只輸出本次計算任務相關的輸入、結果與計算步驟；是否納入其餘參考計算改由報告外層設定，產出的報告本文不含展開按鈕或參考分界文字。
  - 父任務：DEV-024
  - 證據：47 個 unit tests、typecheck、targeted lint、build、live T01 桌機／390 UI QC（含兩種設定狀態）
  - 計入交付：否

- ✓ DEV-024 [交付點] [完成] [P1] [本機完成] 報告改為不同計算方式對照版型
  - 摘要：雙軌報告先比較採用結果，再依計算依據呈現連續公式步驟；計算過程不重複列出主題採用值或結果主題小標，並移除無效換算訊號。
  - 父任務：DEV-022
  - 證據：SPEC-001、45 個 unit tests、typecheck、targeted lint、build、1440／390 UI QC
  - 計入交付：是

- ✓ DEV-023 [交付點] [完成] [P1] [本機完成] 有效容積換算設計處理水量
  - 摘要：在正常建案入口新增 T06，輸入設備有效容積後依算法 A 換算設計處理水量。
  - 證據：ADR-011、SPEC-001、SPEC-002、QA-001、QC-001
  - 計入交付：是

- ✓ DEV-022 [交付點] [完成] [P1] [本機完成] 無核發流程的正式報告輸出
  - 摘要：任何使用者可直接產出正式報告，案件與報告共用編號。
  - 證據：ADR-010、QC-001
  - 計入交付：是

- ✓ DEV-021 [交付點] [完成] [P1] [已發版] Firebase Spark 純靜態 SPA 重構
  - 摘要：完成 Vite SPA、Anonymous Auth、Firestore 與靜態 Hosting。
  - 證據：ADR-009、QC-001
  - 計入交付：是

- ✓ DEV-012 [交付點] [完成] [P1] [已發版] Firebase production 發版
  - 摘要：已發布至專用 Firebase Spark project 並完成 production smoke。
  - 證據：QC-001
  - 計入交付：是

- ! DEV-011 [交付點] [阻塞] [P2] [等待人類資料] 真實案件平行試算
  - 摘要：以去識別案件比對人工結果與系統結果。
  - 阻塞：缺少 3～5 個去識別案件、人工結果、來源假設與可接受差異。
  - 計入交付：是

## Current

### DEV-037｜雙算法選值依據統一呈現

狀態：`原選值依據修改及本輪報告對照表／緊湊工具列已部署／正式資產與路由 smoke 通過／資料載入 UI QC 待有效案件`

節點類型：開發點

父任務：DEV-036

是否計入產品交付完成：否

原始需求邊界：使用者指出算法 A、B 的選值依據分置於不同位置，使閱讀邏輯不一致，並要求依統一的對照方式修改。

任務目標：讓使用者在輸入設定與報告中都能依相同欄名和順序閱讀算法 A、B 的資料；報告值以本次已保存計算快照為準。

風險等級：`Medium`

開發範圍：

- 將原「來源參考與選值理由」改為「本案選值依據」，算法 A、B 以並列欄位呈現相同順序的本案計算方法、資料來源、本案採用參數、選值理由及補充資料。
- 算法 A 保留必填的來源類型；「本案選值依據」區的理由與補充證據選填。理由留白不新增表單必填限制或缺少理由警示；已有文字仍隨輸入保存並列入報告摘要。載入既有案件時保留已存理由，對舊 `selectionReason` 提供顯示相容；既有工程輸入驗證維持不變。
- 算法 B 明確呈現本案採用的人數法／面積法、餐飲類型、附錄 5 來源表參數、每日 t 的來源表值與計算採用值及覆寫狀態；允許補充理由和證據。
- 算法 B 的選值來源、理由與證據以 optional metadata 隨輸入保存並列入報告輸入摘要；計算公式與查表／覆寫行為不變。
- 所有新增欄位顯示可見標籤；補充資料收合為選填區塊；不在其他位置重複顯示選值摘要。
- 雙算法報告第 2 章沿用輸入設定頁的 A／B 對照表樣式、表頭與任務適用列順序；T01、T03、T05 依任務呈現對應欄位，避免把兩軌欄位併成兩份清單後留下空白格。
- 報告只讀已保存 snapshot 的輸入與計算步驟代入值；需要補列來源表值時，僅在規則代碼、版本與 checksum 完全相符時使用對應版次。未完成、不適用、快照未記錄及選填未填寫均在儲存格明示。
- 報告的 A／B 表格與輸入設定頁共用比較項目標籤；不變更公式、計算資料或已保存 snapshot schema，也不讀取工作台未保存編輯值。
- 報告預覽標題、報告設定與保存／PDF 操作整合為桌機緊湊卡片式工具列；以使用者標記的 1242 × 668 畫面區域 261.6px 為基準，桌機工具列控制區目標不超過 105px（至少減少 60%），較窄畫面依序換列或堆疊且不可水平溢出；正式 PDF 維持唯一主要按鈕。
- 工具列以單一淺色卡片承載；標題與返回連結、報告設定、保存／輸出按鈕各自成組，選中設定具清楚但克制的底色與邊界，操作群組以細分隔線區分；不增加額外操作或改變按鈕層級。

驗收標準：

- 雙算法工作台只有一個「本案選值依據」區塊，A、B 以相同欄位次序並列呈現；窄版先顯示 A 再顯示 B。
- 兩側均清楚顯示本案方法、資料來源、本案採用參數、選值理由及補充資料；B 的方法與餐飲類型、所有當前適用的查表參數均可辨識。
- B 時間列能分開呈現來源表 t、計算採用 t 與目前使用來源表／使用者調整狀態；T05 來源值不一致時明示兩種方法各自採用來源值。
- 「本案選值依據」區中 A、B 的選值理由與補充證據選填；A 的資料來源類型仍必填。理由留白不新增表單必填限制或顯示缺少理由警示；既有工程輸入驗證不變。已填文字與舊案件來源／理由／證據均可保存、載入並列入輸入摘要。
- 開始計算、查表、餐飲類型切換及 t 覆寫計算行為不因新增依據欄位而改變。
- 雙算法報告第 2 章與輸入設定頁維持相同 A／B 欄位、共用比較列名稱及任務適用順序；表格各儲存格沒有未說明的空白或破折號。
- 報告參數只來自保存的輸入快照、保存的計算步驟代入值，或 checksum 一致的規則版本；變更工作台但未保存時不影響既有報告。
- 1242px 桌機畫面以同一卡片呈現報告標題、設定與操作；標題／返回位於左上、設定位於左下、操作群組靠右跨列。相較參考畫面標記的 261.6px 區域，卡片高度至少減少 60%。1024px 與 390px 版面保持可讀且無水平溢出。
- 主要背景、標題、返回連結、選項與操作按鈕形成清楚視覺群組；所選報告範圍容易辨識，正式 PDF 仍是唯一主要按鈕。
- 草稿預覽、草稿 PDF 與正式 PDF 使用相同表格內容與呈現，不改變正式報告資料契約。

Spec Impact Preflight：`Presentation contract update`。更新 SPEC-002 §8，明定雙算法報告採用輸入設定頁的對照表結構並依保存快照取值；不改公式、snapshot schema 或輸出資料契約。

驗證結果：工具列在隔離瀏覽器排版畫面以 1242、1024、390px 寬度檢視；桌機與 1024px 控制卡高 75px，對照使用者原標記的 261.6px 高區域約減少 71%；390px 高 185px；三種寬度均無水平溢出。`npm run typecheck`、修改檔 ESLint、修改檔及開發文件 Prettier、161 modules production build、`git diff --check` 通過。Build 有 Vite config 相容性及 bundle 大小警告。Firebase Hosting 已發布 commit `3ef2b9d`；正式首頁與指定報告 route HTTP 200，線上 JS／CSS SHA-256 與本機 build 完全相同，資產含報告比較表及緊湊工具列。指定案件 ID 在正式站不存在，故資料載入後的報告畫面尚未驗證；未讀取其他正式案件、未寫入資料。未執行測試套件。

變更紀錄：

- 2026-10-07：依使用者要求，報告雙算法輸入條件改沿用輸入設定頁 A／B 對照表；共用列標籤，依已保存快照與計算步驟顯示值，並明確呈現未完成、不適用、未收錄及選填空值狀態。未執行 typecheck、build、UI QC 或部署。
- 2026-10-07：依使用者要求，將報告標題、設定與保存／PDF 操作整合為緊湊工具列；隔離 CSS 版面檢視顯示 1242px 桌機標記區域高度約減少 76%，1024px 與 390px 無水平溢出。完整本機模擬器受埠綁定權限限制未能啟動；案件頁互動 QC、typecheck、build 與部署待辦。
- 2026-10-07：依使用者回饋美化工具列，加入淺色卡片、標題／返回連結、選中選項與輸出群組的層次；隔離 CSS 檢視確認桌機控制卡 75px、對照原標記區域約減少 71%，各寬度無水平溢出。完整案件互動 QC 與部署仍待辦。
- 2026-10-07：依使用者要求執行正式部署；typecheck、修改檔 lint／format、production build 通過。Firebase CLI 回報憑證失效，沙盒外重試亦無有效登入，因此 Hosting 尚未發布；需重新登入後續行。
- 2026-10-07：使用者完成 Firebase 重新登入後，commit `3ef2b9d` 已部署至正式 Hosting。首頁與指定報告 route HTTP 200，線上 JS／CSS 與本機 build SHA-256 相同；指定案件 ID 不存在於正式站，資料載入後 UI QC 待有效案件。

### DEV-036｜雙算法比較列呈現面積同步選項

狀態：`實作完成／本次 UI QC 待補`

節點類型：開發點

父任務：DEV-033

是否計入產品交付完成：否

原始需求邊界：用餐區面積依最新決策提供可選同步；其他欄位維持獨立輸入，欄位定義、算法差異與查表解釋由問號說明呈現，不另顯示不同步標籤或欄位下方提示。

範圍承接：本任務以最新決策取代 DEV-033 原先「面積只顯示一欄」的呈現方式；算法公式與資料契約不變。

任務目標：讓使用者在逐列比較算法 A／B 時，能選擇同步用餐區面積，並辨識其他僅主題相關、仍須分開輸入的欄位。

開發範圍：

- 用餐區面積在算法 A、B 各顯示一個可編輯欄位，並以預設勾選的「同步兩邊」控制雙向同步；取消後分開保存。
- 載入兩側已保存的不同面積時保留各自值，並預設取消勾選，避免靜默覆寫。
- 重新勾選時以最後修改的一側帶入另一側；若本次頁面尚未修改，以算法 A 為同步來源。
- 比較列不另顯示「不同步」標籤；欄位定義、統計期間與來源差異保留在各列問號說明中。
- 比較表各欄位下方不顯示補充提示；保留參數值、細項標籤與單位，說明內容由對應問號開啟。
- 算法 B 面積換算參數的來源與不另填理由收在欄位問號說明中，表格內以簡短來源提示搭配純說明問號呈現。
- 算法 B 面積換算參數列顯示目前帶入的 n、n₀；面積反推時說明 n₀依候選面積查表。
- 算法 A 面積換算參數欄位各自顯示「人員密度」「翻桌率」細項標籤。
- 不改變其他輸入資料流、公式、查表、保存或換算行為；同步選項不新增案件資料欄位。

驗收標準：

- 雙算法比較表中的面積列有算法 A、B 兩欄與同步核取方塊，初始為勾選；勾選時編輯任一欄同步另一欄，取消後可輸入不同值。
- 載入面積相同或只有一側有值的案件時預設勾選；載入兩側不同值時保留兩值並預設取消。
- 取消後重新勾選會依最後修改的一側更新另一側；尚未編輯時以算法 A 值為準。
- 算法 B 面積換算參數列依目前餐飲類型與面積顯示 n、n₀；n₀無有效表值時清楚提示，反推任務則標明依候選面積查表。
- 算法 A 的密度與翻桌率標籤在桌機與輸入欄同行，窄版移至欄位上方以保留數值輸入寬度；單位與問號說明維持可辨識。
- 用餐區以外的欄位修改任一側，不會因本次變更而自動同步或換算另一側；算法定義或單位差異可由欄位問號說明辨識。
- 比較列不顯示額外關係標籤或欄位下方補充提示；T01／T03／T05 桌機及 390px 版面維持不截斷、不溢出。

Spec Impact Preflight：`Compatible exception`。更新 SPEC-002 §6 的比較列呈現，移除關係標籤與欄位下方補充提示，沿用問號說明；不改公式、來源資料或案件資料契約。

驗證結果：source-level review；`git diff --check` 通過。未執行測試套件、build 或 UI QC，畫面結果尚未驗證。

### DEV-035｜工作台所有查表參數改用覆蓋視窗

狀態：`實作完成／本次 UI QC 待補`

節點類型：開發點

父任務：DEV-034

是否計入產品交付完成：否

原始需求邊界：使用者要求所有需要查表的選項沿用用水量表的覆蓋視窗設計，並確認全部改為彈窗。

任務目標：讓使用者在填值、編輯覆寫或選擇來源類別時，就能從對應欄位開啟查表；表格不再內嵌展開於表單。

風險等級：`Medium`

開發範圍：

- 算法 A 的 q、密度／翻桌率及安全係數 k 參考表，於單算法與雙算法工作台以覆蓋視窗提供；安全係數類別與 exact k 的說明彈窗皆可直接查看 A／B／C 餐飲形式和 exact k 範圍，對照系統引用的 SRC-LEGACY-FULL 歷史原件 PDF 第 6–7 頁。安全係數類別彈窗依使用者最新要求刪除 k 範圍與跨算法不同步的補充段落，保留欄位定義及分類表。
- 算法 B 的 Wm′／Wm、依餐飲類型適用的 k 與每日使用時間 t 參考表，於單算法與雙算法工作台從對應欄位的問號開啟；說明與參考表同窗顯示。Wm′／Wm 與每日 t 的人數法／面積法欄均固定呈現，並依 T01／T02、T03／T04、T05 標示本案採用方法。
- 查表問號以深色實心呈現，純說明問號以淡色外框呈現；尺寸與位置一致，並提供欄位化的輔助標籤。
- 所有 modal 保留目前適用類別標示，並可由關閉鈕、點遮罩或 Esc 關閉。
- 僅調整參考表入口與呈現方式，不改公式、表格值、預填／覆寫邏輯或案件資料。

驗收標準：使用者可由相應問號開啟欄位說明與查表 modal；查表與純說明問號尺寸和位置一致，顏色重量有區別；背景欄位列高度不因表格內容改變；算法 A 安全係數類別與 exact k 的說明彈窗皆列出 A／B／C 餐飲形式、exact k 範圍及來源；單算法與雙算法的 A、B 查表內容一致；算法 B 的 Wm′／Wm 與每日 t 來源表都固定列出人數法、面積法，並分別在 T01／T02、T03／T04、T05 標示人數法、面積法、兩者皆採用；390px 窄版表格可在 modal 內閱讀且頁面無水平溢出；關閉 modal 不修改欄位值。

Spec Impact Preflight：`Presentation contract update`。細化 SPEC-002 §6 的查表開啟方式；工程公式、來源資料與案件契約不變。

驗證計畫與結果：既有 TSX ESLint、TSX／CSS Prettier 與隔離 Playwright 結果，驗證的是前一版獨立參考表按鈕。之後已將說明與表格整合到問號彈窗、調整兩種問號樣式，並讓 Wm′／Wm 與每日 t 來源表依 T01／T02、T03／T04、T05 標示人數法、面積法或兩者。2026-10-05 刪除安全係數類別補充段落後，當前工作區 `npm run typecheck` 與 `git diff --check` 通過；未重跑 lint、格式檢查、測試套件或工作台 UI QC。待複驗桌機與 390px 下各查表彈窗、尺寸一致性、表格捲動、關閉方式及頁面水平溢出。

本次安全係數分類補充：依系統引用的 SRC-LEGACY-FULL 歷史原件 PDF 第 6–7 頁核對 A／B／C 共 18 項分類內容。官方 103.11.28 修正版將 B 類列為「中餐類」，歷史原件列為「火鍋類」；本 UI 沿用算法 A 現有來源並明確連結該版本。隔離 headless browser 在 T01 雙算法頁 1242×668 與 390×844 檢視彈窗：三欄與來源連結可見，窄版表格寬度 340px、頁面寬度 390px，無 page error；未操作使用者分頁、修改案件資料或執行計算。

### DEV-034｜比較列覆蓋視窗顯示算法 A／B 用水量參考表

狀態：`入口整合實作完成／本次 UI QC 待補`

節點類型：開發點

父任務：DEV-033

是否計入產品交付完成：否

原始需求邊界：使用者指定將各自的用水量參考表放在工作台雙算法比較表的「用水量參數」列，後續明確要求表格改成覆蓋式。

任務目標：讓使用者在比對算法 A 的 q 與算法 B 的 Wm′／Wm 時，從各自欄位問號開啟同時包含說明及參考表的覆蓋視窗，且不改變比較列高度。

風險等級：`Medium`

開發範圍：

- 算法 A 臺北市 q 範圍表由 A 欄位問號開啟覆蓋視窗；同表保留給單算法工作台使用。
- 算法 B 用水量問號參考表固定列出人數法 Wm′ 與面積法 Wm，並以「本案採用」標示目前任務適用的方法；比較表主欄仍只顯示本案適用的參數，資料沿用既有 rule seed。
- 說明與表格在同一覆蓋視窗呈現，不撐高比較列；可用關閉鈕、點遮罩或 Esc 關閉。移除比較模式下方重複的 A q 表，保留 B 的每日使用時間 t 查表入口。
- 不改公式、工程參數來源、案件資料、選值理由或計算行為。

驗收標準：

- T01、T03 的 B 用水量參考表均同時列出 Wm′／Wm，分別標示本案採用的人數法或面積法；主欄只顯示適用參數。T05 的參考表同時列出並標示兩種方法。
- 點擊各自欄位問號後顯示說明與查表覆蓋視窗，底下比較列高度不變；可用關閉鈕、點遮罩或 Esc 關閉。
- 390px 窄版可讀且頁面無水平溢出；表格若需捲動僅限表格容器。
- 單算法案件的 q 參考表仍可展開；展開／收合不修改案件資料。

Spec Impact Preflight：`Compatible exception`。細化 SPEC-002 §6 的來源表位置；工程公式、資料來源與案件契約不變。

驗證計畫與結果：先前隔離 Playwright 唯讀驗證及列高／390px 證據，針對舊版獨立參考表入口。本次改為問號內整合說明與表格後尚未重跑 UI QC；待複驗 T01／T03／T05、單算法、按鈕尺寸與顏色，以及手機表格與頁面溢出。未操作使用者既有分頁或執行計算；本次未執行測試套件。

### DEV-033｜工作台雙算法輸入逐列比較

狀態：`本機實作與 UI 驗證完成（T01／T03／T05 桌機；T01 390px 手機）`

節點類型：開發點

父交付點：DEV-021

是否計入產品交付完成：否

原始需求邊界：使用者要求讓算法 A／B 容易比較，將相同屬性盡量放在同一列且保持呈現方式一致，並指示先建立 checkpoint commit 再開始執行。

任務目標：在雙算法工作台用一張共同比較表呈現算法 A、算法 B 對應輸入；保留算法各自的資料意義、單位、查表參數、覆寫行為與計算資料流。

風險等級：`Medium`

開發範圍：

- 將分類／餐飲型態、人數、水量參數、使用時間 t、安全係數 k 與維護週期放在同列比較；依任務顯示面積或設備能力欄位。
- 明確標示不同時間基準、定義不同的參數與單一算法未使用的項目，不暗示數值可直接互換。
- 共用用餐區面積只保留一個輸入，更新後同步到兩算法。
- 算法 B 查表參數以唯讀值呈現，t 保持可編輯；算法 A 輸入與來源選值欄位持續保存原有案件資料。
- 雙算法窄版按欄位逐項呈現 A、B；單算法工作台維持既有表單。
- 不變更公式、案件資料結構、結果表或報告輸出契約。

驗收標準：桌機雙算法資料以同列呈現；人數及 t 的期間單位清楚；查表參數可辨識；A／B 不適用欄位標明原因；面積共用欄位只有一個可編輯輸入；切換餐飲類型時查表 t 更新條件及手動覆寫保留條件不變；單算法表單可用。

Spec Impact Preflight：`Presentation contract update`。更新 SPEC-002 §6；公式、資料契約與報告不變。

驗證結果：`npm run typecheck`、受影響檔案 ESLint、Prettier、`npm run build` 與 `git diff --check` 通過。隔離 demo Emulator UI smoke 驗證 T01／T03／T05 桌機列對齊、共用面積單欄位、t 查表預填及手動覆寫保留；T01 390px 手機版無水平溢出或 page error。三筆預覽案件只寫入本次記憶體 Emulator，停止後資料消失；未執行計算或測試套件。Build 顯示 Vite config native 相容性與 bundle size 警告。固定 `dev:local` 因 8080 被未確認來源的 Java PID 44196 占用而停止；改用隔離連接埠驗證，未終止或連線操作該程序。

### DEV-032｜算法 B t 預填適用查表值且可編輯

狀態：`實作完成 / UI 尚未驗證`

節點類型：開發點

父交付點：DEV-021

是否計入產品交付完成：否

原始需求邊界：使用者要求「系統改成會填入查表的帶入值，使用者可以再編輯」。

任務目標：工作台依本次計算任務及餐飲類型，把算法 B 每日廚房使用時間 t 的適用查表值帶入欄位，讓使用者可直接修改。

風險等級：`Medium`

開發範圍：

- 人數任務帶入 A-37 t；面積任務帶入 A-34～A-36 t。
- T05 共用欄位僅在兩張來源表都有值且相同時預填；不一致或缺值時保留原各自來源表計算。
- 餐飲類型切換時，若欄位仍是原查表值則更新；使用者已輸入不同值時保留該覆寫。
- 欄位值與目前適用查表值相同時，計算仍採來源表值且不保存為案件覆寫；編輯成其他值才覆寫。
- 更新 SPEC-001 與 SPEC-002 的有效契約，不變更公式、來源參數或案件資料架構。

驗收標準：初始欄位顯示適用查表值且可編輯；選擇餐飲類型後帶入對應值；切換類型不覆蓋使用者已修改的值；手動值能覆寫計算；查表值不會被誤存為覆寫來源。

驗證結果：source-level data flow review、`git diff --check` 通過。未執行測試套件、typecheck、build 或瀏覽器 UI 驗收；browser automation 啟動因 Windows error 5 退出，未操作既有案件分頁或寫入案件資料。待 browser automation 可用時確認初始帶入、類型切換、手動修改及計算效果。

### DEV-031｜重複執行 dev:local 時重用同專案 runtime

狀態：`完成 / PowerShell 5.1 Reuse Smoke Passed`

節點類型：開發點

父交付點：DEV-021

是否計入產品交付完成：否

原始需求邊界：使用者執行 `npm run dev:local` 遇到 Firebase Auth／Firestore port taken，要求修復。

任務目標：讓本機啟動入口辨認本專案已啟動的 Firebase Emulator Suite 並重用其服務；若預設 Emulator 埠被其他服務占用，選擇可用埠啟動且讓 Vite 連線到實際埠號。

風險等級：`Low`

開發範圍：

- 依 Firebase CLI project-specific hub locator、存活 PID 與 Hub API 確認 `demo-grease-trap` 的 Auth／Firestore runtime。
- 若本系統 Vite 頁面已在 3100 回應，列出既有 URL 並成功結束；否則重用 emulator 啟動 Vite。
- 預設 Auth／Firestore／UI／Hub／logging 埠被占用時，依序選取鄰近可用埠，產生本次啟動專用的暫存 Firebase config，並把 Auth／Firestore 實際埠傳給 Vite。
- 將 Firebase CLI 的 `XDG_CONFIG_HOME` 暫指向本次 runtime 暫存目錄，避免碰觸使用者全域設定；結束時還原並清理暫存資料。
- 使用 ASCII 頁面標記，避免 Windows PowerShell 5.1 誤讀 UTF-8 中文字串。
- 對未能確認為本專案的 Vite `3100` 占用，列出 PID／程序名稱並停止啟動；不終止程序。
- Test／E2E 維持原本獨立啟動與清理行為。

驗收標準：同專案 runtime 不因重複呼叫而重啟；Firestore 等 Emulator 預設埠被占用時改用可用埠並正常提供服務；未知程序不被終止，Vite 埠錯誤訊息可識別 PID／程序名稱。

Spec Impact Preflight：`No product contract impact`。只變更本機啟動器與 README 操作說明。

驗證結果：PowerShell AST 語法解析、`git diff --check` 與 `npm run dev:local` 啟動／重用 smoke 通過。Windows PowerShell 7.6.5 在 Firestore `8080` 與 Emulator UI `4000` 被外部程序占用時改用可用替代埠；HTTP `/cases` 回應 200，Hub 回報 Auth `9099`／Firestore `8081`，重複執行辨認並重用同專案 Emulator／Vite。外部程序未終止；runtime 依使用者「開始執行」要求保持運作，清理 owner 為本任務。未執行測試套件。

### DEV-030｜全系統「算法依據」用語統一

狀態：`已部署 / Local Gates Passed / Production Static Smoke Passed / Browser Visual QC Not Verified`

節點類型：開發點

父交付點：DEV-028

是否計入產品交付完成：否

原始需求邊界：將報告中的「計算依據」改為「算法依據」，並要求其他地方一併統一。

範圍：報告摘要與參數標籤、計算狀態提示、工作台說明、有效規格與驗收文件；不變更算法、公式、參數、資料結構或歷史任務紀錄。

驗收標準：所有目前產品程式不再輸出「計算依據」；報告摘要、工作台提示、缺軌提示與參數標籤均顯示「算法依據」；計算結果與資料契約不變。

風險等級：`Low`

Spec Impact Preflight：`Intentional terminology update`。程式與有效 SPEC／ADR／QC 已同步；計算、公式、參數及資料契約不變。

驗證結果：格式、型別、受影響檔案 lint、production build 與 `git diff --check` 通過。Unit tests 未執行。

正式 Hosting 已部署；root、報告 route 與規則 route 均回應 HTTP 200，線上 JavaScript bundle 包含「算法依據」且不含舊用語。Browser screenshot QC 未充分驗證：CUA Node process 連續兩次意外退出；使用者既有分頁未操作，沒有新增或修改正式案件資料。

### DEV-029｜案件歷史版本保留與唯讀查看

狀態：`完成 / Local Verified / Production Feature Smoke Passed`

開發文件成熟度：`RD Implementation Ready`

架構定案：`已定案`

節點類型：交付點

父交付點：無

是否計入產品交付完成：是

原始需求邊界：使用者在案件清單只看得到最新的「版本 2」，明確要求能查看歷史版本並先寫開發文件，之後要求「繼續補到架構確定」；本輪依已定案契約完成產品實作、提交並發布正式 Rules／Hosting，並在取得一次性授權後以可辨識 production fixture 完成完整 history smoke，驗證後已清理。

風險等級：`Medium`

#### Human Decision Brief

- `1A`：刪除案件時，永久刪除目前版本與所有歷史版本，不改成封存流程。
- `2B`：歷史版本可用目前報告版型重新輸出 PDF，但畫面、文件與檔名都必須標示「重新產生」，不得宣稱是當時原始 PDF。
- Rejected：`1B` 封存案件；`2A` 第一版僅唯讀、不提供 PDF。
- 決策來源：使用者於 2026-09-21 以引導短碼 `1A 2B` 明確選定。

#### 任務目標

建立新版本後，舊版本不得再被最新資料覆寫；使用者可從正常案件入口找到同一案件的版本紀錄，並以唯讀方式查看當時保存的案件輸入、計算結果與報告資料。最新版本仍是唯一可編輯版本；歷史版本可依目前版型重新輸出 PDF，但必須清楚揭露這不是當時的原始輸出。

#### Current Architecture Impact

- 現行 Firestore 只有 `cases/{caseGroupId}` 單一 aggregate document；建立新版本會直接覆寫該文件並清除舊計算與報告資料。
- 本功能新增「目前案件 head + 分離的不可變歷史快照」資料概念，影響 repository、revision transaction、Rules、routes、案件清單、工作台與報告輸出。
- 專案仍維持 Firebase Spark 純靜態 SPA、Anonymous Auth 與共享案件模型；不新增 server runtime、Storage、角色或核發流程。

#### Document Ownership

- [ADR-012](decisions/ADR-012-immutable-case-revision-subcollection.md)：唯一架構權威；負責 storage path、atomic transaction、Rules invariants、`DELETING` 刪除協定與已接受風險。
- [SPEC-003](specs/SPEC-003-case-version-history.md)：唯一產品契約；負責 routes、可見狀態、唯讀邊界、錯誤恢復與 acceptance。
- [QA-002](qa/QA-002-case-version-history.md)：唯一驗證契約；負責 fixtures、FMEA、測試案例、gate commands 與 evidence。
- 本節只管理執行狀態、切片順序、交接邊界與 re-entry；不得在此複製三份權威文件的細節。

#### Implementation Slices

1. `Data + Rules`：擴充 `case-store.ts`／`firestore-case-store.ts` 的 archive、history 與 deletion APIs；更新 `firestore.rules`，不改 `firestore.indexes.json`。
2. `Application`：改寫 `revision-service.ts` 走 atomic archive；在 `repository.ts` 接上 idempotent delete；新增 `history-service.ts` 與歷史 report service。
3. `Routes + UI`：更新 `app-router.tsx`；新增 history list／detail／report views；`cases-list.tsx`、`case-workbench.tsx` 增加正常入口與 `DELETING` 狀態。
4. `Report provenance`：在 `domain/report/html.ts` 與 report preview 純呈現層加入 `REGENERATED_HISTORY`，不得改 archive snapshot。
5. `Verification`：完成 unit、Rules integration、format、lint、typecheck、build；另以 task-owned 8180／9199 emulator 與 3210 Vite 完成 desktop／tablet／mobile Playwright E2E，測試後清理 runtime。

#### Architecture Handoff

- 可直接決定：模組內命名、純重構、測試 helper 與不改變契約的元件拆分。
- 不可自行改變：資料路徑、exact snapshot、transaction 邊界、Rules 關係、routes、`DELETING` lifecycle、PDF provenance 或既有資料相容策略。
- 若必須改用 embedded history、非原子 copy、靜默截斷、可信任 backend 或新增計費服務，停止實作並回 ADR-012 review。
- UI 採最小入口：案件列表以版本文字或單一「歷史版本」連結進入，不新增重複 action 欄；工作台只增加一個次要入口；刪除中只顯示一個「繼續刪除」恢復動作。

#### Out of Scope

- 還原目前已被覆寫且沒有外部備份的歷史內容；不得依版本號推測或捏造版本 1。
- 保存或下載「當時原始 PDF」；本階段只允許以目前版型重新產生並清楚標示。
- 歷史版本逐欄差異比較、紅線標示、變更原因紀錄、還原為目前版、分支版本或複製成新案件。
- 匯入舊 PDF、外部備份或其他系統紀錄來重建歷史版本。
- 改變 Anonymous Auth、共享案件模型、核發流程或新增其他正式環境／provider／migration；本次 release 依既定 gate 另行記錄。

#### Acceptance Summary

- 建版原子保留舊版，且只有目前版可編輯；歷史版 direct URL 可唯讀重載。
- 歷史報告只用 archive snapshot，並在預覽、本文及檔名標示「重新產生」。
- 刪除永久涵蓋 head 與全部 archives；失敗可續跑，完成前不得宣稱成功。
- 缺失的早期版本明示「早期版本未保留」，不得補值或偽造。
- 1440／1024／390 的正常、loading、empty、missing、error 與 deleting 狀態均可辨識且無頁面水平溢出。
- 完整 acceptance 以 SPEC-003 為準；驗證案例與證據以 QA-002 為準。

#### Release Impact Note

本功能已依 release gate 發布 Firestore Rules 與 Hosting；Firestore 歷史資料契約、SPA routes 及 client transaction 行為均隨 commit `2e1d261` 發布。production Auth／Firestore 唯讀 boundary 與完整 history flow 均已以 CLI browser smoke 驗證：使用者明確授權的一次性 production fixture 完成建版、封存、歷史唯讀、歷史報告重新產生與整案刪除，清理後無殘留資料。未執行 production migration；本次寫入僅限該一次性測試資料且已透過產品刪除流程清除。

#### Execution Boundary

本文件已達 `RD Implementation Ready`，且架構已定案；DEV-029 已完成本機實作與可重現驗證，commit `2e1d261` 已發布正式 Rules／Hosting。未執行 production migration 或正式案件寫入／刪除。

驗證結果：

| Gate                                             | 狀態                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unit tests                                       | Passed: 11 files / 51 tests                                                                                                                                                                                                                                                                               |
| Firestore Rules／repository integration          | Passed: 1 file / 7 tests                                                                                                                                                                                                                                                                                  |
| format check                                     | Passed                                                                                                                                                                                                                                                                                                    |
| lint                                             | Passed                                                                                                                                                                                                                                                                                                    |
| typecheck                                        | Passed                                                                                                                                                                                                                                                                                                    |
| production static build                          | Passed: 160 modules                                                                                                                                                                                                                                                                                       |
| production Rules deploy                          | Passed: `firestore.rules` compiled and released to `jenfu-grease-trap-calculator`                                                                                                                                                                                                                         |
| production Hosting deploy                        | Passed: `https://jenfu-grease-trap-calculator.web.app`; published asset matches local `dist` hash                                                                                                                                                                                                         |
| production static smoke                          | Passed: canonical `/` and SPA `/cases/production-smoke-route` returned 200; title and asset hash matched                                                                                                                                                                                                  |
| production authenticated read-only smoke         | Passed: anonymous Auth succeeded; `/cases` loaded 9 records; all 9 existing `/history` routes loaded and correctly showed `尚無歷史版本`; current production report route loaded expected headings/results; Playwright console reported 0 errors／warnings                                                |
| production archived-history detail／report smoke | Passed: explicit one-time disposable fixture created through UI; version 1 archived when version 2 was created; history list／read-only detail／history report regeneration passed in compact and complete modes; deletion removed head + archive and both direct routes then showed `找不到這筆共享案件` |
| production smoke transport note                  | Two late Firestore Listen `ERR_QUIC_PROTOCOL_ERROR.QUIC_NETWORK_IDLE_TIMEOUT` console entries appeared after 172s／208s idle connection timeouts; no page error, runtime error, failed user operation, or data-integrity symptom was observed                                                             |
| production report-setting label smoke            | Passed: fresh cache-busted production route displayed `精準計算-只計算此次目的` and `完整計算-連相關參考資訊皆計算`; calculation/report output unchanged                                                                                                                                                  |
| Playwright E2E                                   | Passed: desktop-1440、tablet-1024、mobile-390；含歷史清單、唯讀明細、歷史報告重新產生預覽                                                                                                                                                                                                                 |
| `git diff --check`                               | Passed                                                                                                                                                                                                                                                                                                    |
| task-owned runtime cleanup                       | Passed: 8180／9199／3210 released; temp config removed                                                                                                                                                                                                                                                    |

Spec Impact Preflight：`Intentional replacement`。SPEC-003 定義預計取代 SPEC-001「建立新版本只更新單一案件 aggregate 並清除舊資料」的未來契約；在產品尚未實作前，SPEC-001 仍描述目前行為。ADR-012 鎖定新資料與交易架構；ADR-009 的 Spark、Anonymous Auth 與 client-only 邊界維持不變。

ADR 判定：已新增 ADR-012，因 storage path、atomic transaction、deletion recovery 與 report provenance 是跨模組且難以逆轉的長期決策。若未來改採可信任 backend，再建立新 ADR；不得直接改寫 ADR-012 的威脅模型。

相關文件：ADR-012、SPEC-003、QA-002、SPEC-001 第 5～8 節、SPEC-002 第 4／6／7 節、ADR-009、ADR-010、DEV-021。

變更紀錄：

- 2026-09-21：依使用者明確要求建立 `Brief Ready`；記錄正常 UI 入口、唯讀歷史、未來保存邊界及既有版本無法憑空還原的限制。
- 2026-09-21：記錄引導決策 `1A 2B`，補齊資料、權限、UI、刪除、歷史 PDF、錯誤恢復與 evidence 契約，升級為 `RD Contract Ready`。
- 2026-09-21：依「繼續補到架構確定」完成 ADR-012、exact CaseDocument archive、Rules `getAfter` 雙向交易、`DELETING` 可重試刪除、歷史 report provenance、implementation slices 與 QA-002，升級為 `RD Implementation Ready`；本輪未實作產品功能。
- 2026-09-21：依 RD 技術主管審查收斂文件責任，DEV 只保留執行切片與交接邊界；架構、產品契約與驗證分別以 ADR-012、SPEC-003、QA-002 為唯一權威。
- 2026-09-21：完成 DEV-029 Data／Rules、application、history routes／UI、歷史報告 provenance 與 resumable delete；51 unit、7 Firestore integration、desktop／tablet／mobile Playwright E2E、format、lint、typecheck、build 通過。E2E 使用 task-owned 8180／9199／3210 runtime，測試後已釋放。
- 2026-09-22：依使用者要求提交 commit `2e1d261`，發布 `firestore.rules` 與 `dist/` 至 `jenfu-grease-trap-calculator`；canonical static smoke 與 asset provenance 通過。修正 smoke runner 採 `domcontentloaded` 加明確 DOM readiness，production Auth／Firestore read-only boundary 通過：`/cases` 9 筆、9 個 history route 均正確呈現 `尚無歷史版本`、目前案件 report route 載入。取得使用者一次性正式測試資料授權後，建立 `GTC-260922-01`／`HISTORY-FLOW-SMOKE-ONE-TIME`，完成 REPORT_DRAFT、版本 2 建立、歷史清單／唯讀明細／精簡與完整歷史報告重新產生，接著刪除整案；刪除後 current／history direct URL 均回報找不到共享案件，確認 head 與 archive 已清理。測試未留下正式資料；長時間 listener 只記錄兩筆 late QUIC idle timeout，未影響功能操作。
- 2026-10-01：依使用者回饋將報告設定文案更新為「精準計算-只計算此次目的」與「完整計算-連相關參考資訊皆計算」；commit `8492a34` 通過 format、lint、typecheck、51 unit tests、build，已發布 Hosting，cache-busted production route 驗證新文案生效。

### DEV-028｜報告計算任務與參考計算視覺分層

狀態：`Complete / Local Verified`

節點類型：開發點

父任務：DEV-024

是否計入產品交付完成：否

原始需求邊界：使用者要求在第 3 章「本次設計結果」增加計算目的的最終值重點標示；其後要求第 4 章保留既有順暢計算順序與全部計算內容，只以 UI／文字輔助區分需求重點與參考資料。

風險等級：`Low`

開發範圍：

- 先依案件 `taskCode` 判斷本次計算任務，再只對該任務所對應的 `VALUE` 輸出儲存格加上淡藍底、左側主色線與數值層級。
- 流量任務只強調「設計處理水量」；設計需求任務強調流量、油脂量及有效容積；反推任務強調可支援人數與面積。
- 預設報告只列出與本次計算任務直接相關的輸入、結果及計算步驟，避免參考計算模糊主結果。
- `NOT_COMPLETED` 與 `NOT_APPLICABLE` 維持原有狀態文字、色彩與弱化層級，不將缺值誤標為最終值。
- 報告預覽上方的「報告設定」提供二選一：`精準計算-只計算本次計算任務`、`完整計算-包含參考計算`，預設選擇精準計算；報告本文內不放切換控制或展開按鈕。
- 選擇完整計算時，依原有順序靜態列出完整輸入、結果與計算步驟，不改變計算順序。
- 完整計算模式在每個算法首次進入參考步驟前顯示「以下為參考計算」靜態分隔線；精簡計算模式不顯示該分隔線。
- 草稿預覽、草稿 PDF 與正式 PDF 均使用當下選定的報告設定；設定只影響呈現，不改變案件或計算資料。
- 第 4 章只對本次計算任務的最終結果加上淡藍底與左側主色線；參考計算結果維持一般層級。
- 設備能力反推人數同時產生流量與油脂兩個候選上限時，只強調實際控制（較小）的候選值，避免把非控制條件誤認為最終值。
- 只調整報告組裝與 UI 呈現，不改變計算公式、採用值、snapshot schema 或輸出資料契約。

驗收標準：

- 預設報告的第 2～4 章只列出符合本次計算任務的資訊，且不增加重複文字。
- `T01`、`T03`、`T06` 只強調設計處理水量；其他結果即使有值也不得升級為主焦點。
- 無法計算與未完成狀態不帶最終值強調樣式。
- 報告外層提供上述二選一設定且預設為精準計算；報告本文不出現任何互動控制。
- 選擇精準計算時，T01/T03 的參考輸入、非主要任務結果列與參考計算步驟不出現在報告中，第 4 章標題為「本次計算任務過程」。
- 選擇完整計算後，參考輸入、非目的結果列與參考計算步驟皆按原順序靜態呈現，第 4 章標題為「完整計算過程」。
- 選擇完整計算後，每個含參考步驟的算法只在首次進入參考內容前顯示一次「以下為參考計算」分隔線。
- 草稿與正式 PDF 必須跟隨當下設定，不可因輸出流程重新加入或遺漏參考資訊。
- 桌機與 390px 窄版不產生 overflow；列印樣式沿用同一視覺層級。
- unit、typecheck、targeted lint、build 與實際瀏覽器畫面 QC 通過。

Spec Impact Preflight：`No contract drift`。本次只調整報告 HTML/CSS 呈現，不需修改 SPEC-001 或新增 ADR。

相關文件：DEV-024、SPEC-001。

變更紀錄：

- 2026-09-21：修正「建立新版本」在應用內瀏覽器中缺乏可見反應的問題，改為頁面內確認區塊，保留確認／取消流程與既有版本建立邏輯。
- 2026-09-21：依使用者回饋統一案件清單各欄位次要資訊的區塊顯示與行高，修正版本、地點與模式文字未對齊的問題。
- 2026-09-21：依使用者回饋微調案件清單排版，穩定欄位比例、收斂列距，並保留行動版卡片式呈現。
- 2026-09-21：依使用者審視回饋，為第 3 章可用最終輸出值增加背景、左側重點線與數值層級。
- 2026-09-21：修正判斷基準；由「所有有值輸出」改為「符合案件 taskCode 的主輸出」，T01 僅強調設計處理水量。
- 2026-09-21：第 4 章保留原步驟順序與全部計算內容，新增需求目的提示及「本次目的／參考計算」標示，且只加強目的最終值。
- 2026-09-21：依使用者選定方案 B，移除每一步的行內標籤，改為每種算法首次進入參考內容時只顯示一次「以下為參考資訊, 與此次計算目的無關」分界。
- 2026-09-21：依使用者審視回饋，放大參考分界字體並增加上方留白。
- 2026-09-21：依使用者審視回饋，草稿參考資訊改為每算法一個原生折疊區，預設收起；正式報告靜態呈現，列印強制保留參考內容。
- 2026-09-21：依使用者最終回饋，移除報告本文內的參考資訊按鈕；改由報告外層「報告設定」決定是否納入參考計算，預設只輸出需求目的資訊，草稿與正式 PDF 同步套用。
- 2026-09-21：依使用者回饋，將報告設定改為互斥二選一，顯示「精簡計算-只計算此次目的」與「完整計算-連同參考資訊一同完整計算」，避免核取方塊語意不清。
- 2026-10-01：依使用者回饋，將報告設定文案更新為「精準計算-只計算此次目的」與「完整計算-連相關參考資訊皆計算」；僅調整可見文案，不改變計算與報告呈現邏輯。
- 2026-10-01：依使用者回饋移除規則清單的開發者術語；臺北市來源改顯示「原始文件未標示版次」，不在畫面揭露 `legacy.1` 內部識別碼，原始識別碼仍保留於資料與計算追溯。
- 2026-10-01：依使用者回饋將無版次的規則清單顯示簡化為「無」。
- 2026-10-01：依官方函文查證臺北市來源原始發布日為 2008/08/11，將日期寫入規則清單版本欄。
- 2026-10-01：依內政部官方修正令查證附錄 5 來源日期為 2020/07/10，將第二列版本欄同步改為日期格式。
- 2026-10-01：依使用者回饋將規則清單拆為「版本／發布日期」兩欄；兩套來源版本皆顯示「無」，日期獨立呈現並保留內部規則識別碼。
- 2026-10-01：依使用者回饋將規則清單第一欄改為「文件名稱」，移除文件名稱中的算法前綴，並新增備註欄標示「本系統算法A／本系統算法B」。
- 2026-10-01：依使用者回饋收斂規則清單桌機欄寬；改採內容寬度並限制長文件名稱／來源換行，避免空白欄位撐開水平捲軸。
- 2026-10-01：依使用者確認的統整表，將目前介面與報告的計算類型統一稱為「計算任務」、報告主要範圍稱為「本次計算任務」、補充步驟稱為「參考計算」；同步更新 SPEC-001、SPEC-002、QC-001 與報告文案斷言。commit `7b72bee` 通過格式檢查、修改檔 ESLint 與 build，已發布 Hosting；正式報告路由與 JS 資產回應 200，資產含五處新文案。未執行 unit suite；Playwright／UI 執行器受 Windows 權限阻擋，因此沒有畫面截圖驗證。
- 2026-09-21：依使用者回饋，將原參考資訊分隔線恢復至完整計算模式；精簡計算模式維持不顯示。
- 2026-09-21：依使用者回饋，將報告操作改為「儲存草稿版本／輸出草稿 PDF／輸出正式 PDF」，並將保存動作與 PDF 輸出動作分組呈現。
- 2026-09-21：依使用者回饋收斂報告水平線；移除案件摘要上緣、各算法第一步上緣及參考分界後的重複線條，保留章節、算法與參考資訊所需的單一分界。
- 2026-09-21：依使用者回饋移除每個大章節標題的底線，改以標題字級、留白與內容分組維持章節層級。
- 2026-09-21：依使用者回饋移除算法步驟區塊與下一算法之間的底線，保留留白以維持計算順序與分組辨識。
- 2026-09-21：依使用者回饋移除所有計算步驟之間的橫線，改以留白與步驟標題維持閱讀順序；參考資訊文字分隔線保留。
- 2026-09-21：依使用者回饋將報告案件資料中的「修訂」文案改為「版本」，保留原版本數值與資料邏輯。
- 2026-09-21：依使用者回饋將第 1 章案件資料摘要由彈性文字區塊改為「項目／內容」表格，保留原欄位與順序。
- 2026-09-21：依使用者回饋將第 4 章算法標題統一改為「使用算法B-…／使用算法A-…」，避免「計算依據」與實際算法識別混淆。
- 2026-09-21：依使用者回饋將案件資料表改為雙組並排、內容靠左，將 5 列摘要壓縮為 3 列並保留欄位順序。
- 2026-09-21：依使用者回饋將算法顯示與輸出排序統一為算法A（臺北市工務局衛工處設計說明）後算法B（內政部給排水規範附錄 5），涵蓋規則清單、模式選擇、輸入欄、結果比較與報告章節。
- 2026-09-21：修正第 2 章輸入表的長文字值繼承數值欄不換行而跨越相鄰儲存格；長理由現在在原欄位內換行。
- 2026-09-21：依使用者回饋移除第 1 章案件資料表的「項目／內容」標題列，保留案件資料列與左右雙組結構。
- 2026-09-21：依使用者回饋將完整計算模式的參考資訊分隔線改為左右對稱、文字置中的版式。
- 2026-09-21：依使用者回饋將計算步驟的 L/min 結果統一以一位小數四捨五入，與結果比較表的顯示一致。
- 2026-09-21：依使用者回饋將整個使用者介面的「修訂」文案統一改為「版本」，涵蓋案件清單、工作台、確認訊息與錯誤訊息。

驗證結果：

| Gate                    | 狀態                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| unit tests              | Passed: 10 files / 48 tests                                                                                                |
| typecheck               | Passed                                                                                                                     |
| targeted lint           | Passed: 報告 HTML、service、preview UI 與單元測試                                                                          |
| production static build | Passed: 156 modules                                                                                                        |
| UI desktop／390         | Passed: 預設選精準計算；切換完整計算後參考資訊依原序出現並顯示分隔線；二選一互斥、無展開按鈕且無 overflow                  |
| 視覺證據                | Playwright live route `/cases/bee53ded-12aa-4c4c-b9fc-94edb4ff7c09/report` 桌機與 390px 截圖、兩種設定狀態、DOM 與寬度量測 |
| runtime cleanup         | Passed: task-owned Playwright browser closed；既有 port 3100 與使用者分頁保留                                              |
| full-repo lint          | Baseline fail: 4 個既有 `react-hooks/set-state-in-effect`，不在本次修改檔案                                                |
| `git diff --check`      | Passed                                                                                                                     |

Spec Drift / Convergence Check：`In sync`。本次為呈現層優化，計算與報告輸出契約沒有變更。

### DEV-024｜報告改為不同計算方式對照版型

狀態：`Complete / Local Verified`

節點類型：交付點

父交付點：DEV-022

是否計入產品交付完成：是

原始需求邊界：使用者審視三份「不同計算方式對照」原型後，明確要求依該方法執行優化。

風險等級：`Medium`

開發範圍：

- 報告第 3 章保留各計算依據的採用值對照。
- 第 4 章依各計算依據呈現連續步驟，步驟目的文字保留設計處理水量、清除週期油脂量、有效容積、人數與面積的辨識資訊。
- 個別公式改列「步驟 1、步驟 2」，不再生成 `4.1.1` 類公式章節。
- 只有 L/h 結果需要列出 L/min 換算；原生 L/min 結果不得重複顯示相同換算值。
- T06 保持臺北市 Q/V 單軌，不捏造內政部 Q/G 對應公式。

驗收標準：

- 雙軌人數、面積與反推案件均以相同資訊骨架呈現兩套依據。
- 各連續步驟保留公式、代入內容、數值算式、原始結果與必要單位換算；不重複列出第 3 章已呈現的採用值，也不顯示結果主題小標。
- 報告 HTML 不含公式型子章編號，未知公式仍以安全的「其他計算」群組呈現。
- targeted unit、typecheck、build 與 1440／390 實際畫面 QC 通過。

Spec Impact Preflight：`Intentional replacement`。DEV-022 原「公式步驟延伸為 4.1.1」契約由本 DEV 取代；正式報告輸出、編號、snapshot 與列印流程不變。

相關文件：SPEC-001、DEV-022。

變更紀錄：

- 2026-09-21：依使用者核准的審稿原型建立任務並進入 RD。
- 2026-09-21：完成結果主題分組、公式步驟降階、必要單位換算、T06 單軌邊界及面積法語意修正。
- 2026-09-21：依審視回饋移除第 4 章各結果主題的重複採用值，只保留公式步驟計算結果。
- 2026-09-21：依審視回饋移除第 4 章結果主題小標，改為各計算依據的連續步驟。
- 2026-09-21：依審視回饋縮小「代入內容」標籤字級，使其與其他步驟欄位標籤一致。

驗證結果：

| Gate                    | 狀態                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| unit tests              | Passed: 9 files / 45 tests                                                                                                                 |
| typecheck               | Passed                                                                                                                                     |
| targeted lint           | Passed: `src/domain/report/html.ts`、`tests/unit/report-html.test.ts`                                                                      |
| production static build | Passed: 156 modules                                                                                                                        |
| UI 1440／390            | Passed: 1440 人數／面積／反推／T06；390 人數／T06；無 overflow、visible error、console error                                               |
| 視覺證據                | `output/playwright/dev-024-*.png`、`output/playwright/dev-025-*.png`、`output/playwright/dev-026-*.png`、`output/playwright/dev-027-*.png` |
| runtime cleanup         | Passed: task-owned browser closed、port 3110 released；既有 port 3100 未觸碰                                                               |
| full-repo lint          | Baseline fail: 4 個既有 `react-hooks/set-state-in-effect`，不在本次修改檔案                                                                |
| `git diff --check`      | Passed                                                                                                                                     |

Spec Drift / Convergence Check：`In sync`。實作、SPEC-001、DEV-024 與驗收一致；ADR-010 的正式輸出、編號、snapshot 與列印決策未變，不需新增 ADR。

### DEV-023｜有效容積換算設計處理水量

狀態：`Complete / Production Verified`

風險等級：`Medium`

執行邊界：本機程式、測試、規格與 UI 驗證；另完成正式 Firebase Rules/Hosting 發布，不修改既有正式案件，僅使用可刪除 smoke fixture。

驗收標準：

- 建案頁新增「我知道設備有效容積，要換算設計處理水量」。
- 選取後只允許算法 A；schema 與 Firestore Rules 也拒絕其他模式。
- 工作台只要求有效容積與資料來源；`500 L` 顯示 `50 L/min`。
- 報告保留輸入、來源、`Qhour=6×Veff` 與 L/min 單位換算。
- targeted unit、typecheck、Rules integration、build 與 1440／390 UI QC 通過。

相關文件：ADR-011、SPEC-001、SPEC-002、QA-001、QC-001。

驗證結果：

| Gate                          | 狀態                                |
| ----------------------------- | ----------------------------------- |
| typecheck                     | Passed                              |
| unit tests                    | Passed: 9 files / 41 tests          |
| Rules／repository integration | Passed: 1 file / 6 tests            |
| production static build       | Passed: 156 modules                 |
| UI 1440／390                  | Passed: no overflow／visible error  |
| report formula trace          | Passed: 500 L → 3000 L/h → 50 L/min |
| test data／browser cleanup    | Passed                              |

本變更已部署至 DEV-012 的獨立 Firebase project；正式 Hosting smoke 已驗證 T06、報告內容與列印 fallback。

### DEV-022｜無核發流程的正式報告輸出

狀態：`Complete / Production Verified`

決策：任何使用者都可直接產出正式報告；不建立送審、覆核、核准、角色或核發狀態。草稿與正式報告沿用同一 snapshot，正式版直接使用案件編號 `GTC-YYMMDD-00` 與案件修訂版次。

已完成：

- 報告頁新增 primary CTA「產生正式報告」，既有動作改名為「產生草稿 PDF」。
- 尚未保存草稿時，正式報告動作會先保存當下 snapshot。
- 案件與正式報告共用 `GTC-YYMMDD-00`，已刪除 `RDR-` 轉換邏輯；檔名只附加 `RNN` 版次。
- 正式 PDF 移除草稿標記，封面與頁首顯示報告編號及版次。
- 本機 Vite preview 的 PDF helper 可保存至測試輸出資料夾；正式 Hosting 使用相同正式 HTML 開啟瀏覽器列印視窗，提示使用者另存為 PDF。
- 報告「案件資料」改為緊湊的標籤／值排列；客戶、設置地點、需求目的與計算依據資訊完整保留，不再使用逐列大型表格。
- 報告標題改為實際文字章節編號：`1`～`4` 為主章，計算依據為 `2.1`／`4.1`；當時的公式子章編號已由 DEV-024 連續步驟版型取代。
- 新增 ADR-010，並同步 overview、SPEC、QA、QC、README 與文件地圖。

驗證狀態：

| Gate                               | 狀態                        |
| ---------------------------------- | --------------------------- |
| targeted format / lint / typecheck | Passed                      |
| unit tests                         | Passed: 9 files / 37 tests  |
| production static build            | Passed: 156 modules         |
| E2E 1440／1024／390                | Passed: 3 tests             |
| 正式 PDF                           | Passed: 4-page A4 visual QC |
| 實際地端產出                       | `GTC-260914-02-R01.pdf`     |
| temporary E2E runtime cleanup      | Passed: port 3210 released  |
| `git diff --check`                 | Passed                      |

本變更已部署至 DEV-012 的獨立 Firebase project；正式 Hosting smoke 已驗證 T06、報告內容與列印 fallback。

### DEV-021｜Firebase Spark 純靜態 SPA 重構

狀態：`Complete`

基線：`c5af308 chore: checkpoint public Firebase workflow`

目標：把 Next.js 全端版本改為可部署至傳統 Firebase Hosting 的 Vite + React SPA，只使用 Anonymous Auth 與 Firestore client access。

已完成：

- Vite、React Router 與 static `dist/` build。
- 自動匿名登入 gate；登入完成前不顯示案件或主要操作。
- Firestore client repository、strict document schema、transaction version／revision。
- 案件清單、建案、工作台、雙軌計算、刪除、修訂與動態 routes。
- 報告草稿 snapshot、隨站 Noto Sans TC、A4 print CSS、資產 ready gate 與瀏覽器列印／另存 PDF。
- Firestore Rules：未登入拒絕、已登入共享存取、collection／欄位／型別／長度限制。
- Hosting `dist` 與 SPA rewrite。
- 移除 server runtime、API Routes、Admin SDK、server session、Storage adapter 與 server PDF renderer。
- 新增 ADR-009，並同步 README、overview、SPEC、QA、QC 與文件地圖。

驗證狀態：

| Gate                                       | 狀態                |
| ------------------------------------------ | ------------------- |
| format check                               | Passed              |
| lint                                       | Passed              |
| typecheck                                  | Passed              |
| unit tests                                 | Passed: 35          |
| Firestore Rules／repository integration    | Passed: 5           |
| production static build                    | Passed: 155 modules |
| E2E 1440／1024／390                        | Passed: 3           |
| production source forbidden-pattern search | Passed              |
| `git diff --check`                         | Passed              |

Stop conditions：

- 不自行建立或修改 Firebase production project。
- 不啟用 Blaze 或任何計費。
- 不部署到既有 PDM／ProJED project。
- Java 缺失時可先完成不依賴 Emulator 的 gate，但 integration／E2E 不得誤報通過。

### DEV-012｜Firebase production 發版

狀態：`Complete`

發版證據：

- 目標：獨立 Firebase Spark project `jenfu-grease-trap-calculator`，未使用 PDM／ProJED。
- 網址：`https://jenfu-grease-trap-calculator.web.app`。
- release commit：`f0ccc1c refactor: ship static Firebase Spark SPA`。
- Hosting release：`1784302105130000`；version：`ca30cb18c51ffbae`。
- Firestore Rules 部署前已與本地內容完全相同，本次未重複發布 ruleset。
- production bundle SHA-256：`34d0577c23a41077d2383576abb54820219b8fb8115f8f6f5ab6564edf31e2d8`，線上與本地相同。
- post-deploy smoke：Anonymous Auth、Firestore 讀取、未登入 403、雙匿名 session、SPA routes、console／page error／overflow 全數通過。
- Hosting rollback 參考：前一 version `db5ac97927fc618a`；Rules rollback 參考 ruleset `301e841c-e32b-47a7-842c-e8e237964914`。

### DEV-011｜真實案件平行試算

狀態：`Pending Human`

恢復條件：提供 3～5 個去識別案件、人工結果、來源假設與可接受差異。不得以 UI 看似合理取代工程結果比對。

## Completed / Historical

| DEV          | 結果                                                          |
| ------------ | ------------------------------------------------------------- |
| DEV-001～005 | 專案骨架、規則來源、雙軌計算核心與 orchestrator 完成          |
| DEV-006      | 依 ADR-004 取消產品／證書匹配                                 |
| DEV-007      | 案件清單、精靈與計算工作台完成                                |
| DEV-008      | 舊覆核流程已由一人作業及 ADR-009 取代                         |
| DEV-009      | 舊 PDF production 已移除；現行為 report draft + browser print |
| DEV-010      | unit、integration、E2E 與 UI QC 基礎建立                      |
| DEV-013～017 | 建案資料、報告資訊、來源分類與 CTA 調整完成                   |
| DEV-018～020 | Firebase 過渡架構與一人作業；現已由 DEV-021 取代 runtime 部分 |

歷史實作細節由 git baseline 與 ADR 決策鏈保存，不得將已取代的 server、session、Storage 或正式核發流程當成 active contract。

[DEV-039 固定帳號驗收](specs/SPEC-039-case-acceptance.md#固定測試帳號驗收待驗) · Platform DEV-026，P1 接續，尚待實測。
