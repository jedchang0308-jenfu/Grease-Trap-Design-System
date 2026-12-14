# DEV-038 共用 SSO 消費端驗收

<a id="release-guard"></a>

## 2026-12-14 本站維護與回復工具

**第 5 代現況與修復。** 20:31（台北）已建立初版無 DB 維護標籤，原版 `logout-1d33d08` 仍為 100%。20:32 兩個公開維護網址的 `/healthz` 回 404，排空前停止。Cloud Run 12:31:40–12:34:00 UTC 該修訂日誌有原生 HTTP 啟動成功及四筆案件／Session 503，沒有外部健康請求。符合 [Google 對保留路徑的說明](https://issuetracker.google.com/issues/554732235)。只驗 503 的替代方案遭自動審查拒絕，未執行。下方六項專測與「未送出維護」為初版歷史。

本次從 `replace-hold` 銜接，勿重新執行 `prepare-hold`。20:37 唯讀試算確認第 5 代、etag 與原模板符合，未送出變更。待主控安排後依[雙路徑准入](../specs/SPEC-004-jenfu-platform-onboarding.md#seven-site-capacity)替換 0% 標籤，確認初版 RETIRED。操作端須改用 `planStep(step, snapshot, logs, publicGet)`，第四參數為不加權杖或 Cookie 的原生 fetch 或保留其參數的計時包裝。由規劃器在原版排空、候選提升、正式驗證時直接核對 HTTP。不得沿用初版外部探測器或以原生探針取代公開 200。新標籤驗證失敗時保持舊版 100%，讀回並依下述取消流程處理。

新專測共八項。首輪六項通過，loopback 遭沙箱拒絕，合成 SSO URL 另因測試替身將查詢字串誤判為頁面而失敗。按 pathname 修正替身及開放本機回環後兩項補驗通過。相同產品映像於無網路唯讀容器驗得兩個 200 與四個 503，確認應用 HTML 標記，已清理。證據在 f772 的 `output/local-data/dev038-release-65433a78/holding-r2-isolation.json`，首敗保留於 `window.jsonl`。新標籤公開回應、排空、Job、遷移、正式切流與真人驗收均待執行。

[產品 #14](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/14) 合併版 `65433a78` 與已驗候選同樹。本站 Artifact Registry 的 OCI 索引 `00296c38…` 已讀回，Linux AMD64 子映像 `9ddc4b2e…` 同時供應用與 Job 使用。下列工具及測試在 Docker 建置範圍外。上輪「未建立正式候選映像」描述當時狀態。

[本站規劃器](../../scripts/dev038-release.mjs) 不持有憑證、不送出雲端變更。主控負責當次共同容量准入、入口維護、發布時窗及逐站授權。原生 Cloud Run v2 操作者每一步使用 `readInventory(get)` 取得完整分頁，再用 `planStep(step, snapshot, logs)` 規劃一個請求。get 只讀 v2 路徑，logs 是指定執行的原始 Cloud Logging entries。請求限原專案及本站，僅在記憶體使用，禁止記錄環境內容。每次等 operation 完成再重讀即時狀態，結果不明先讀回，不重送。不得以本工具取代全站准入。

1. `verify-original` 核對舊版。輪到本站才做 `prepare-hold`，舊版固定 100%，維護標籤 0%。維護修訂無 VPC、環境或掛載，只以 node:http 回覆健康檢查 200、其他 503。驗證標籤與實際回應後才 `drain`。若取消，`cancel-hold` 移除標籤。切至維護後須確認舊版無流量、無標籤，原生 Active 為 CONDITION_FAILED 且 revisionReason 為 RETIRED，其餘可連線修訂為零。
2. `bind` 將原 Job 改用同一子映像，預設參數改為 inspect，保留原身分與連線設定。每次執行都顯式覆寫。先 `inspect`，僅遇 001、002 已匹配且待套清單為 003、004 才 `migrate`。確認成功後 `post-inspect` 再查。若上次結果不明，先核對執行與紀錄，完成後可查 inspect，禁止直接重送 migrate。若四筆已符合，略過 migrate。
3. `stage` 必須有同一 Job 最新成功 inspect 的唯一 PASS、正確目標、ACL、結構、四筆雜湊相符及零待辦。沿舊修訂設定建立 0% 標籤版，維護仍為 100%。再查容量、核對標籤與本站功能後才 `promote`。以 `verify` 讀回唯一版本、無標籤與維護退役，另驗登入、拒絕與效能。
4. 回復前先確認資料相容及舊版稽核限制。候選已存在時先 `drain` 回維護，待候選退役再 `restore` 指回原修訂，以 `verify-original` 核對。維持 003、004。若需逐筆記名且不能停寫，保持維護，勿恢復舊版寫入。

[隔離專測](../../scripts/dev038-release.test.mjs) 六項通過。HTTP 首次遭沙箱拒絕 loopback，單項補驗通過。其餘使用合成原生回應。唯讀現場規劃確認三個修訂、原版 100%、未結束工作 0，未送出維護。原始摘要在 f772 的 `output/local-data/dev038-release-65433a78/`，含 registry.json 及 prepare-read-2.json。尚未執行正式 Job、排空或切流。

<a id="upgrade-rollback-1214"></a>

## 2026-12-14 既存案件升級與舊版回復

12:25 台北唯讀確認現役仍是下節所列唯一修訂。Artifact Registry 回傳的 OCI 索引 `b859da50…` 內容雜湊相符，唯一 Linux AMD64 子映像為 `d78f32db…`，對應現役修訂。既有 Job 映像 `076dbbd9…` 預設參數為 `migrate`，task 與 parallelism 各 1、重試 0、未結束執行 0。此映像沒有 `inspect`。本機查核身分可讀與更新服務、讀取與更新 Job、執行 Job 及覆寫參數。只查權限，未執行雲端工作，未驗證發布身分的完整權限。

**首次失敗與修正。** 在共用同一隔離測試庫的兩個應用設定下，將本機整合登入的無期限值用正式 Cookie 名稱送出。`605967051` 的 Session 與摘要均回 200 並續發 Cookie。兩者同為 integrated，原讀取未區分是否為本機設定。改由 [HTTP 入口](../../server/app.ts) 只傳明確的 local 設定，[Session 讀取](../../server/auth/session.ts) 在鎖後拒絕非本機的非 finite 紀錄。[同一測試](../../tests/integration/platform-session.pg.test.ts) 修正後兩者均為 401 且沒有續發，本機無期限、任用期限和撤權仍通過。這是合成資料共庫測試，未發現正式環境有此類資料的證據。

**PG 17.12 隔離演練。** 使用 `1d33d085` Git 來源及 `605967051` 加本次兩個 server 檔案修正。Node 24.12.0，僅 loopback。以本機傳輸替代 Cloud SQL Connector，使用分開的受限 runtime、migrator 登入與角色，依 inspect 要求在拋棄式叢集內使用同名資料庫。中央換碼與資格為合成投影，應用 HTTP、v5 驗證、SQL 交易、稽核觸發器與撤權函式均為真實執行。每次換版先關閉舊池。

| 階段 | 觀察 |
| --- | --- |
| 舊版 | 001、002 套用後以有限期登入建案、計算、匯出並封存第一版，建立第二版。 |
| inspect → migrate → inspect | 兩次唯讀檢查均通過。待套用僅 003、004，完成後為空。001、002 名稱、雜湊、時間及案件與封存內容均未變。新增五欄、稽核表及一個觸發器，沒有補造舊稽核、local ledger 或本機人員表。 |
| 新版 | 舊登入到期時間不變，新登入受來源期限限制。有權同事讀到同案及封存版。無資格不發 Session，未登入直接取案 401。撤權刪除一筆 Session，讀歷史 401，重登被拒。第二版計算寫入一筆 UPDATE，操作者、來源、issuer 及 version 5 相符，runtime 無稽核表讀改刪權。 |
| 回復舊版 | 保留四筆 ledger。升級前登入、新版登入、回復後新登入皆可讀第二版、歷史清單及第一版。案件與封存雜湊和回復前一致，三筆登入均有期限，已撤權者仍拒絕。稽核仍一筆。舊版不設定 003 的稽核身分，回復期若要求逐筆留名，須維持停寫。未驗舊版寫案。 |

正式模式的本機登入 POST 回 404，三種 local handoff 及既存庫採納均拒絕。原 CI 使用拋棄式 PG 測試本機功能，無部署步驟。正式 [Dockerfile](../../Dockerfile) 最終只複製建置產物、套件與核心 migrations，不複製本機啟動及匯入腳本或 db/local。[服務入口](../../server/main.ts) 不傳 local 設定，未掛入匯入器。本機功能的共用程式仍在來源中。沿用原同案 35 個 API 與 25 個書籤對照，未重跑全套或耐久。

本機證據在 `output/local-data/dev038-upgrade-1214/`。首敗及修正見 `boundary-1/vitest.log`、`boundary-2/vitest.log`。`upgrade-1/results.json` SHA-256 為 `824bea0e93a4a11db43bb0beda894c8b1cae784e3fb9c04e81e848b7f536e5aa`，含兩版輸入及測試建置雜湊。收據 source 是變更前 HEAD，搭配檔案雜湊判讀。PG 資料目錄已移除、四埠釋放。

既有 `605967051` 的獨立尖峰證據在 `output/local-data/dev038-seven-1214/luna-1/`。10 個合成身分共 400 組摘要加詳情，p95／p99 為 102.99／131.41 ms，峰值 2、最多等待 18、808 次借還相符。這次修正沿用原 SQL 與池，沒有重測尖峰。

**待授權的正式順序。** 由主控核對當時的容量、可回復映像及來源，確認無未結束工作。依發布流程使用通過 CI、來源已綁定的同一候選映像，先透過不連 DB 的維護修訂讓舊版退役並確認無標籤。依[正式前置](../specs/SPEC-004-jenfu-platform-onboarding.md#seven-site-capacity)更新既有 Job，明確覆寫為 inspect，確認 ACL、checksum 與實際 pending，再限所需版本 migrate，inspect 確認無 pending 才啟用候選。Job 依序各占一條維運連線。結果不明先讀回，禁止盲重試。回復時同樣經維護修訂、候選退役、容量重核，再以原映像及實例上限 1 回復，保留 003、004。未建立正式候選映像，未查正式 ledger 或執行正式切換。

<a id="seven-site-capacity"></a>

## 2026-12-14 七站容量 · 油脂截留器

依 [SPEC-004 本站配額](../specs/SPEC-004-jenfu-platform-onboarding.md#seven-site-capacity) 核對。正式來源與草稿候選的 runtime 上限皆為 2，未調整產品或部署參數。本次新增候選 CI 與隔離測試，補上原五連線測具無法證明的排隊與回滾行為。

### 正式環境唯讀盤點

台北時間 11:06:44～11:06:51，`grease-trap-prod` 已就緒，服務與觀察到的 generation 均為 4。服務、範本及現役修訂最大實例皆為 1。唯一可連線修訂 `grease-trap-prod-logout-1d33d08` 承接 100%，單容器，未覆寫啟動命令或參數，沒有其他標籤。另兩個舊修訂 `00001-7p6`、`00002-5v6` 均為 Retired、無流量、無標籤。前者歷史上限為 2，不能直接恢復為可連線版本。

| 讀回位置 | 映像 SHA-256 |
| --- | --- |
| 服務範本指定值，對應 [12/12 維護來源](#production-logout-20261212) | `b859da50f39e5574068aa9b074145c65fcb487354dcacdb178e2c16cc7b89121` |
| 現役修訂容器 image 與 status.imageDigest，供七站核對 | `d78f32db0722801199fc0d465d39538cd526255893bef0d2fa9a824e42e3e7e4` |
| 既有 `grease-trap-prod-migrate` 工作 | `076dbbd9c247ff5e9d0ed2147e82f9a42c1f461b17e9440895aebf6323c13ca7` |

該工作為單容器、taskCount 1、parallelism 1，盤點時未結束的執行為 0。未啟動工作。這次僅讀本站 Cloud Run 中繼資料，沒有正式 SQL 連線數、CPU 或七站同時負載結果。正式切換前須重新讀回當時各站可呼叫與未退役修訂、所有未結束工作，由主控核對七站容量。

### 來源與連線範圍

- [正式維護來源 1d33d08](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/1d33d085efc63f406899bb524c1c9dc3c4c10c5d/server/db.ts) 與候選 `f9571bf` 的[雲端連線](../../server/db.ts)均明訂 runtime 2、migrator 1。依前次發布紀錄、現役修訂與來源查核，未重新解包正式映像。[Dockerfile](../../Dockerfile) 直接啟動一個 Node 程序。[服務入口](../../server/main.ts)僅建立一次 runtime 池。Cloud SQL Connector 提供按需建立的 stream，沒有另開 pg Client 預熱。Session 與案件交易共用該池，[交易函式](../../server/auth/session.ts)在成功或回滾後歸還，回滾失敗則丟棄連線。SIGTERM 關閉 HTTP 後結束池與 Connector。
- 同一入口的 serve、migrate 與候選新增的 inspect 互斥。雲端工作各使用一條維運連線。inspect 以 ROLLBACK 結束並釋放。未將候選 inspect 能力視為現行工作已具備。
- [本機 prepare](../../server/local-host.ts) 的 owner 池上限 1，在進入本機遷移前已關閉。本機遷移池上限 2，服務就緒查詢沿用 runtime 池。[產生採納基線的 Client](../../scripts/generate-local-adoption-baseline.mjs) 只用於獨立測試庫，DEV-021 觀察與覆蓋工具各自使用一條本機連線，均未進入服務啟動路徑。此次測試建置資料用的 Client 在開啟 runtime 前已關閉。

### 兩條連線的隔離自查

[雲端設定測試](../../tests/unit/platform-pool.test.ts)替換 Connector 的外部呼叫，實際建立 pg 池，驗 runtime 2、migrator 1、尚無請求時連線 0，兩項均通過。[專用 PG 測試](../../tests/integration/platform-capacity.pg.test.ts)沿用本機 connectDatabase、受限 runtime 角色和 createApp。Node 24.12.0、PG 18.4，預置兩個合成 Session。建案人建立一案，另一位同仁在本機 HTTP 讀摘要後讀取同一案。

| 測項 | 結果 |
| --- | --- |
| 空池建立至首個 Session 回應 | 單筆 105.16 ms，含啟動 loopback HTTP |
| 5 批各 3 筆同時讀取，摘要至詳情 | 15/15，p95／p99 均為 32.74 ms，兩者均取第 15 筆排序值 |
| 兩條均借出時透過原連線讀取 numbackends | PG 與池各 2，第三個請求等待 1，歸還後成功 |
| 交易內刪除合成 Session 後故意引發 SQLSTATE 22012 | 回滾後原 Session 仍有效，38 次借出全部歸還，閒置 2、等候 0、關池後 0 |
| 失敗、503、逾時、死鎖 | 均為 0，未見本次連線洩漏 |
| 程序 CPU | 應用、測試與 HTTP 用戶端共用 Node，經過 324.64 ms，累計 CPU 391 ms，未量 DB CPU |

首輪限制角色以 `pg_stat_activity.backend_type` 篩選得到 0，未進入讀取批次。改用獨立庫 `pg_stat_database.numbackends` 核對後在新庫通過。兩輪皆移除專用庫並確認埠釋放。本次量測不涵蓋 IAM 冷啟動、真實登入、瀏覽器繪製、長時間洩漏或正式 CPU 降幅。

證據在獨立工作樹 `output/local-data/dev038-seven-1214/`。正式 `cloud-run.json` SHA-256 為 `8093251edd114e5839fb0b000f8bb671776c0b1b918cb12e807b741b137dd0b4`。首敗見 `dev-1/vitest.log`。通過批次見 `dev-2/inputs.json`、`receipt.json`、`metrics.json`（量測 SHA-256 `e39f2738413dcdf42d6af7dc3c62c455255e6edbd2023947b459e4ada0e4e59e`）。本機測試時基底為 `f9571bf`，新增測具以 inputs.json 綁定，前後雜湊無差異。

**重現與回復。** 在專用 loopback PostgreSQL 建立全新空庫 `grease_capacity_test_<批次>`，需能建立本機測試角色。只對此庫設定 `GREASE_CAPACITY_TEST_DATABASE_URL`，執行 `node node_modules/vitest/vitest.mjs run tests/integration/platform-capacity.pg.test.ts --maxWorkers=1 --reporter=verbose`。獨立尖峰驗證另用新庫設定 `GREASE_CAPACITY_PEAK=true`，以十個不同合成 Session、20 批各 20 筆讀取執行，交主控協調，未計入上表。正式環境無本次變更需回復。後續若需還原，經不連 DB 的維護修訂、確認候選已退役且無標籤後，再依當時核實的相容映像與上限 1 恢復，禁止雙版本同時連線。

<a id="cases-health-20261213"></a>

## 2026-12-13 新版共用案件入口（審查候選，未發布）

基底為 `29ab8fdae78b7fbdf2eb1cbfbdff147694b49322`（含 #12、#13），中間版為 `be6914f0b75f81544317e5763d6214ae1d29325a`，審查候選產品為 `c3d9073`。Windows、Node 24.12、PostgreSQL 18.4、Chromium headless 149.0.7827.55，連線池上限 5。除早期併發外，效能量測使用單瀏覽器、單分頁。本站真實 createApp、Vite platform 產物、Session、SQL、案件與瀏覽器。上游以原生測試的 v5 交接 fixture、一次性 code、PKCE、替代資格投影及模擬「其他」連結提供。未經真人 Google、實際 Portal、Cloud Run 或 Cloud SQL。前後兩個時間窗有其他專案的主機負載，不能把差異全數歸因於程式。

### 2026-12-14 六小時耐久收尾

受測版本為 [c3eb466](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/commit/c3eb4669c01e002fe437504d5ff72a72d0345cac)，包括 c3d9073 產品、書籤對照工具與本輪文件。[草稿 PR #14](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/14) 的[既有 CI](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/actions/runs/49118015460) 通過，含 PostgreSQL 17 的 inspect、瀏覽器、採納與匯入流程。

台北時間 **2026-12-13 21:59:54.963 至 2026-12-14 03:59:56.419**，從暖機與普通組結束算至最後一筆書籤，實跑 **6 小時 1.456 秒**。依 12/13 22:54 的決定，沿用原程序並計入已跑時間。03:59:54.963 滿 6 小時時已完成 711 輪。最後一輪完成後共 712 輪（編號 0～711），輪次連續，1,567 次操作全數成功，無非預期 503。另注入 72 次 Session 503，全部重試恢復。

| 單頁旅程 | 操作數 | 失敗 | 清單就緒 p50／p95（ms） | 已保存案件可操作 p50／p95（ms） |
| --- | ---: | ---: | ---: | ---: |
| 已登入重開 | 712 | 0 | 78／157 | 112／212 |
| 直接開書籤 | 712 | 0 | 未載入清單 | 48／77 |
| 模擬跨站入口 | 143 | 0 | 235／387 | 286／565 |

每輪閒置 30 秒，712 段均無頁面請求。閒置結束時池中連線數與等候數均為 0，未量操作尖峰。App 與測試共用的 Node 程序截至最後一次閒置快照累計耗用 CPU 82.907 秒，平均占單核心 0.384%。每小時 RSS 中位數依序為 124.9、185.3、255.1、300.5、303.2、305.6 MiB。第六小時最低 270.2、最高 311.5 MiB，曾回落，中位數仍緩升。這份資料無法單獨判定 App 的記憶體用量或正式站 CPU 降幅。

**退出與清理。** 收尾前核對受測檔案雜湊無差異。外部監督程序在完整輪次後向專屬測試主控台發出中斷，Vitest 退出碼 130，無視窗瀏覽器 128，App 測試程序與 PostgreSQL 均為 0。原 72 小時啟動器在第 97 行記錄 `RuntimeException`，狀態 `failed`、退出碼 1。**迴圈後的案件文件相等比對未執行**，未取得整套測試通過的結果。03:59:58.716 已確認 60441、60442、21672 埠釋放並移除本次專用 PG 目錄。

獨立工作樹的 `output/local-data/dev038-soak-1213/` 保留原始啟動指令與退出紀錄 `events.jsonl`、受測雜湊 `inputs.json`、程序與磁碟紀錄 `watch.jsonl`、時限與退出碼 `six-hours.jsonl` 及清理收據 `cleanup.jsonl`。逐筆 `measurements.jsonl` 的 SHA-256 為 `83f0c945b66d90cf4f79c922ce4d7ae4bd1de31915cb2fab9433ca202f061eed`，每小時統計 `summary-6h.json` 為 `c08c9f2e3651d7b3a2a7a4e10d608d6fc1ffa8e6fc2f48ffa50cfb60f51af564`。

### 同案權限

另以相同版本與獨立合成庫執行權限補驗。A 由畫面建立雙算法案件，第一版計算後匯出並封存，第二版完成計算。七個 API 覆蓋完整清單、摘要清單、詳情、歷史清單、第一版、現行預覽及第一版報告。五個舊書籤為清單、案件、歷史、現行與第一版報告。逐項結果在 `output/local-data/dev038-20261213/abc-1.json`（SHA-256 `36d9747ac97b520f5be22b4c0997abc0421fc6bd3bc68b0c943af37fe0440bc9`），臨時測試原始碼封存於同目錄 `abc-harness.ts.txt`。

| 身分 | 兩種清單 | 案件 | 歷史及封存版 | 兩版報告 | 五個舊書籤 |
| --- | --- | --- | --- | --- | --- |
| 建案人 A | 200 | 200 | 200 | 200 | 全部可見 |
| 有資格同事 B | 200 | 200 | 200 | 200 | 全部可見 |
| 無資格 C，未獲整合登入 | 401 | 401 | 401 | 401 | 全部要求登入 |
| 無資格 C，獨立登入 | 403 | 403 | 403 | 403 | 全部提示無資格 |
| B 經撤權函式失效並撤回任用 | 401 | 401 | 401 | 401 | 全部要求登入 |

五種情境的 **35 次 API、25 次舊書籤**均符合預期。無權及撤權組沒有查詢受保護的畫面資料，API 拒絕本文不含該案。B 再登入遭拒，A 再讀仍為 200。案件文件摘要相同僅涵蓋這次權限測試。上游資格為測試投影，跨站正式資格仍由主控驗收。

### 審查版本 c3d90731ef991caf3bcc1475c834ad9ad45dfccf

工作台模組抵達後直接掛載，避免書籤在身分確認後又等約 300 ms 才開始取案。登入與逐次資料授權維持不變。前端入口 SHA-256 為 `55575d0bb36b7088666508f5a99c2832530b7572dedc4eb1d8afa374cc0f9433`。每組每條路徑各 30 筆，輪替資料量，270/270 成功，無 503、無逾時。下表單位 ms，每格為 p50／p95。

| 旅程 | 普通 | 歷史 ×10 | 人員 ×5 |
| --- | ---: | ---: | ---: |
| 模擬入口至 callback | 98／186 | 100／163 | 100／215 |
| 跨站至身分確認 | 247／335 | 254／312 | 242／328 |
| 跨站至清單 | 380／515 | 384／495 | 377／544 |
| 跨站至開案 | 553／695 | 555／665 | 548／702 |
| 已登入重開至清單 | 188／300 | 190／245 | 192／233 |
| 已登入重開至開案 | 239／362 | 245／326 | 242／288 |
| 同案書籤至開案 | 76／153 | 72／175 | 75／125 |
| 跨站清單點入案件 | 165／206 | 163／187 | 162／187 |
| 重開清單點入案件 | 51／62 | 52／81 | 54／67 |

一般、歷史及人員三組分別執行 1,380 次 SQL，執行時間 33.569／33.665／36.095 ms，shared blocks 1,468／1,468／1,518，暫存 I/O 均為 0，普通案件 API 沒有上游授權查詢。清單 JS 272,413 bytes。全程絕對時間符合目標。歷史組書籤 p95 比普通組高 14.4%，超過 10% 門檻。保留第 6、7 輪的 182、175 ms 兩筆，後一筆身分確認已用 161 ms，同一輪其他兩組書籤也達 235、345 ms。這些觀察無法將差異歸因於封存列。

為分辨書籤是否隨封存列增加而變慢，另以相同產品、同一有效 Session、沒有前置 SSO 或清單導航的 60 對書籤交替驗證。120/120 成功。普通組 p50／p95 為 73／93 ms，歷史 ×10 為 72／94 ms，增幅 1.1%。各執行 540 次 SQL、660 shared blocks、上游與暫存 I/O 均為零，DB 執行時間 10.946／10.420 ms。單獨書籤符合門檻，混合旅程的 14.4% 超標保留，待主控在固定負載時窗確認。

另驗 30 秒單週期，無背景請求，Node 與測試程序 RSS 147,091,456 bytes，閒置 CPU 391 ms，池總數與等待均 0。模擬 Session 503 後原登入重試成功，重開、書籤和切換各一次為 106、69、308 ms。單週期僅證明入口可用。

### 原版與中間版 be6914f 的一般負載（毫秒，p50／p95）

每版 10 件、15 筆人員資格資料、10 筆合成封存列。每條路徑先暖機兩次，再各量 20 次。從入口連結 DOM 點擊或原網址導航起算，以清單目標出現、點選、開啟正確案件並出現可輸入欄位為止。以排序後第 ⌈n×p⌉ 筆計算。各版 60/60，無 503 或逾時，逐次讀一次 Session，書籤不讀清單。callback 已包含兌換，期間不累加。

| 操作 | 原版 | 候選 |
| --- | ---: | ---: |
| 跨站至 callback | 104／118 | 138／183 |
| 跨站至身分確認 | 572／594 | 305／377 |
| 跨站至清單 | 693／720 | 467／581 |
| 跨站至開案 | 831／889 | 674／740 |
| 已登入重開至清單 | 546／570 | 222／275 |
| 已登入重開至開案 | 578／604 | 284／344 |
| 同案書籤至開案 | 412／443 | 371／392 |
| 跨站清單點入案件 | 138／163 | 190／223 |
| 重開清單點入案件 | 33／38 | 61／88 |

首次清單所需 JS 由 535,716 降至 272,101 bytes（依腳本 Content-Length 合計，含可由瀏覽器快取回應的檔案）。清單篩選改用既有摘要，另驗報告、工作台與歷史 chunk 未提前載入。工作台按需取得，點入案件本身與模擬交接較原版慢，切頁仍符合 300／800 ms。第一版拆分後書籤退至 680／707 ms，將身分確認移入主入口後重驗如上。

每輪含一次 SSO 及三條旅程。pg_stat_statements 同庫 20 輪合計 1,240 → 920 次，執行時間 27.62 → 25.47 ms，shared blocks 1,060 → 1,060，暫存讀寫 0。每輪 62 → 46 次，DB 執行 1.381 → 1.274 ms，不作純登入耗時計。每次建 Session 兩筆上游投影，獨立清單及他人共用案件讀取窗口上游 SQL 增量 0。普通操作無換碼，原跨站 1／1／0 取用 12/11 的證據，未將 fixture 當中央聯測。保留撤權交易鎖，等待後另取新快照。

### 成長、併發與耐久

順序測試每組每路徑 20 次。普通、歷史 10 → 100、使用者 15 → 75 各 60/60。跨站開案 p95 依次 740、1,229、1,043 ms，重開 344、464、461 ms，書籤 392、450、415 ms。兩組增幅均有超標。三組各 920 次 SQL，DB 執行 25.47、26.88、29.87 ms。分時量測不能分離同機競爭，保留首輪結果。

首版候選與基底的 10 個不同帳號各 10/10，無逾時或 503。候選開案 2,242／3,051 ms，基底 1,157／2,090 ms。此為早期候選的併發觀察。末次單頁短觀察閒置 2 秒無請求。

**2026-12-14 先前補驗與適用範圍。** 自動審查曾在啟動前拒絕補驗。後續經授權，在 `f9571bf` 使用 PG 18.4、無視窗 Chromium 149 與原本上限 5 的測具。不同身分並行登入開案 10/10，p50／p95 為 966／1,035 ms。另有三組各三條路徑各 30 筆，共 270/270，兩項均無 503，另計 6 筆暖機。普通／歷史十倍書籤 p95 為 72／71 ms，增幅 −1.4%，未重現首批 +14.4%。單獨書籤 +1.1% 僅供對照，無法將批次差異歸因於歷史量。末次案件文件相等只涵蓋本次短測。見 `output/local-data/dev038-20261214-concurrent-mixed/measurements.jsonl`（SHA-256 前 16 碼 `C6A16A28AD6B4888`）。上述瀏覽器驗收及六小時耐久均未量測兩條連線下的多人尖峰。

輪替工具 `d8566e0` 以同一頁輪流執行普通、歷史放大、使用者放大，每輪調換順序。PG 合成現行版次固定為 11，封存列只供放大資料量。be6914f 產品的輪替樣本每組每路徑 30 筆，270/270 操作成功。三組依序跨站開案 p95 為 875、874、917 ms，重開 350、323、315 ms，書籤 381、494、388 ms。歷史組書籤增幅 29.7%，仍超標。量測後 Vitest 另掃到格式檢查的臨時 LF 副本，重建非空 schema 遭拒。此命令整體失敗，主測試逐筆保留供診斷。已刪除該臨時副本，後續一律使用新的空測試庫。

### 回歸與界線

- 兩個有資格的身分可共讀已保存案件，含歷史與報告。分頁切換至無資格者後舊搜尋狀態消失，無資格者 403，撤權後既有 Session、原書籤與案件 API 均拒絕。ETag 命中前也經判權。相同身分可從 Session 或清單 503 重試，保持原有篩選。其餘涵蓋原生登出 303 → 401、深連結再登入、停用、期限、授權改版、重複用碼、取消、無關 App 改權、交易中撤權阻擋與合成案件前後資料相等。
- 案件計算、報告、封存、刪除、衝突、回滾、既有本機資料採納與舊 JSON 匯入沿用原測試。未改歷史 SQL。共用 migration 計畫供 inspect 與 migrate，保留本機採納來源校驗及舊版 local 已先套用的順序。無新增 migration。舊完整清單仍供相容讀取，不退役。不動 Firebase、正式資料、IAM、映像、服務或流量。
- 首次 fixture 建案因獨立 HTTP context 沒有瀏覽器安全 Cookie 得 401，改用頁內 fetch。新增分頁測試初次誤用單頁 context，改建共享 context 後通過。開發中 JSX 括號、lint 及換行問題分別修正或以 Git LF 來源驗證。正式已保存案件、中央真人停用、正式 CPU／流量、正式回復映像未驗。

### 證據位置

同一工作樹的 `output/local-data/dev038-20261213/` 存逐筆 JSONL 與同名統計 JSON，僅含合成標記、數量、時間和資源數值。保留原始分母與首敗。初版和分時測試的歷史列僅供放大筆數，非真實案件生命週期。另以案件整合測試驗正式封存流程。工作樹內的原始證據不隨 Git 傳送。

| 檔案 | 用途 | JSONL SHA-256 |
| --- | --- | --- |
| base2 | 29ab8fd 原版 | `a0fed4c106002bd8a0a2da146a777b02524cd5f19a31e974596ae25baa3ab5e1` |
| candidate1 | 開發中間版，含十人併發 | `652c76c3b337d8bbdfe8465c849551de84faae3a4ddf70737773dafb70a492e2` |
| serial | be6914f 產品，單頁順序取樣 | `9082d4acccf3674c76688dec617964882670f92b925e5900918ffcaf21a02b74` |
| paired | d8566e0 輪替取樣，另有副本掃描失敗 | `9eb8da8a9da991d49584e2f3f6b69c472a2854d955e5291c2c74e0603737856a` |
| final | c3d9073 產品，單頁輪替 | `da7f54b3f7543c95f6ad0da4e3e02e6a558c3ffb8ef4848fa2b7ec72e35844d0` |
| bookmarks | 同一 Session 的 60 對書籤 | `5a7468a9dd5d986abd70d7af1f1d0379b73c7593173180e70d1d111822fc0005` |
| cycle | 30 秒閒置與故障恢復 | `884f7a39092c9a92b995db53ceea83d078a3f0d3ff763597119bef866b080f67` |

本機通過 88 項單元、10 項登入與瀏覽器、4 項案件、3 項既有庫採納、3 項匯入、7 項本機啟動與 2 項匯入選項。型別、lint、Git LF 原始檔格式與 platform 建置通過。PG17 受限 inspect 只在既定 GitHub CI 跑，未冒用其環境。本站開發自查，未代替主控獨立驗證。

### 主控重跑

僅在本分支獨立建置後使用。預先在專用 loopback PG 載入 pg_stat_statements，建立全新空庫 `grease_session_test_health_<批次>`。需可建立測試角色、schema 與 extension。每次另開新庫、使用不存在的輸出檔。不得連線共用或正式庫。PowerShell 範例以本次使用的專用埠示意。

```powershell
npm.cmd run build:platform
$env:SESSION_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:21638/grease_session_test_health_trial"
$env:GREASE_HEALTH_FILE="trial.jsonl"
$env:GREASE_SAMPLES="30"
$env:GREASE_PAIRED="true"
$env:GREASE_BOOKMARK_PAIRS="false"
$env:GREASE_SERIAL_ONLY="true"
$env:GREASE_SOAK_SECONDS="0"
node_modules/.bin/vitest.cmd run tests/integration/platform-session.pg.test.ts -t "DEV038 load" --maxWorkers=1 --hookTimeout 60000
```

同一入口將 GREASE_SERIAL_ONLY 設為 false 可加測 10 帳號同時登入。單測書籤用 GREASE_BOOKMARK_PAIRS=true 與 GREASE_SAMPLES=60。往後重跑本輪耐久用 GREASE_BOOKMARK_PAIRS=false、GREASE_PAIRED=false、GREASE_SAMPLES=1、GREASE_SOAK_SECONDS=21600，每輪閒置 30 秒、重開、讀書籤，每五輪跨站、每十輪模擬 Session 503 復原。JSONL 記請求與到達時點、失敗、Node 程序 CPU／RSS、池與等待快照。計數包含測試程序，另需觀察 PG 及主機。測試結束只關閉自有連線和瀏覽器，專用 PG 由啟動者停止及清理。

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
