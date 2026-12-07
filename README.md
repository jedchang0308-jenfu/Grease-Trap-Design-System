# 油脂截留器雙軌計算系統

本專案提供 Firebase 版與 Jenfu Platform 版。Firebase 版沿用 Vite + React 靜態 SPA、Spark Hosting、匿名登入與 Cloud Firestore。以下匿名使用及 Firebase 部署說明適用於原有入口。

Platform 版從 Portal「其他」進入，使用應用自己的工作階段、Cloud Run 後端及 PostgreSQL。兩版各自保存案件。執行 `npm run build:platform` 建置新版前後端，`npm run start:platform` 啟動同源服務。正式容器預設啟動服務；同一映像的 `migrate` 命令只供專屬 migration job 使用。[接入契約](ai-doc/specs/SPEC-004-jenfu-platform-onboarding.md)

> 安全提醒：匿名登入不是公司身分驗證。任何取得網址的人都可能讀取、建立、修改或刪除共享案件。請勿輸入不適合公開連結環境的個資、機密或敏感資料。

## 功能

- 案件清單、建立案件、案件刪除與修訂。
- 內政部給排水規範（附錄 5）Q/G 計算。
- 臺北市工務局衛工處設計說明 Q/V 計算。
- 單軌或雙軌計算、完整性提醒與設計結果。
- 報告草稿預覽、案件內 snapshot、草稿／正式 PDF 與隨站 Noto Sans TC；正式 Hosting 由瀏覽器列印／另存為 PDF。
- `/cases`、`/cases/new`、`/cases/:id`、`/cases/:id/report` 直接開啟與重新整理。

任何使用者都可直接產出正式報告，不需要送審、覆核或核發權限。正式報告直接沿用案件編號 `GTC-YYMMDD-00`，不建立第二套報告編碼；版次使用案件修訂號。本版本不提供正式簽核、核發流程或不可變稽核鏈；舊 `ISSUED` 資料只作唯讀歷史狀態相容。

## 架構

```text
Browser
  -> Firebase Anonymous Auth
  -> React Router SPA
  -> TypeScript / Decimal.js calculation core
  -> Firestore Web SDK transaction
  -> report snapshot + HTML preview
  -> local PDF renderer or browser print / Save as PDF
```

production build 只產生 `dist/` 靜態檔案。專案不使用 server runtime、Firebase Admin SDK、Cloud Functions、Cloud Run、Cloud Storage 或 Firebase App Hosting。

## 本機需求

### 新版案件後端的兩個本機入口

在本工作樹建立已忽略版控的 `.grease-local.env`，設定 `DATABASE_URL` 到已建立的 loopback PostgreSQL database，名稱使用 `grease_*` 或 `jenfu_local_*`。單機與整合使用同一個 database，案件與歷史保存在 `grease_trap_core`。外部管理的 PostgreSQL 由原管理者啟停。

首次對隔離的本機 database 執行 `npm run local:prepare`。此命令需具備建立本機 schema／角色及切換 migrator 角色的資料庫身分，會保留既有案件並依 checksum 重用遷移。平常執行 `npm run local:host`，預設開在 `http://127.0.0.1:1071`，由本 App 的測試工程師或本系統管理員登入。工程師具備既有單一應用資格，本系統管理員透過明示的 `administrator_application_id='grease-trap'` 取得完整案件操作；一般無資格者與別的 App 管理員回應 403。停用或變更 `grease_trap_core.local_people` 的任用會先撤掉該人物舊 session。現有本機資料庫由 ledger 追蹤的 `db/local/002_app_administrator.sql` 前向更新，重跑 prepare 保留後續人工任用異動。

`npm run local:host -- --integrated` 預設使用 `http://127.0.0.1:1070`。需額外設定 `PLATFORM_ORIGIN`（日常 Portal 1000）、`IDENTITY_ISSUER`（既有 Google identity issuer）、`GREASE_TRAP_TEST_IDENTITY_ISSUER`（中央測試 issuer）及 `GREASE_TRAP_LOCAL_SERVICE_TOKEN`（本 client 的私有服務 token）。callback 固定為 `/api/auth/jenfu-sso/callback`，完整網址須登錄於 Portal。Google 沿 v5，中央測試沿 `jenfu.local-host-handoff.v1`，兩者於後端一次兌換並共用既有資格查詢與撤權鎖。整合資料庫須由各 owner 準備 Platform 與 OrgMaster 既有讀取契約。每日操作只檢查本 App session。

採用共用資料服務時，安裝已交付的 `@jenfu/local-data-service` 套件，並設定 `GREASE_TRAP_DATA_BINDING` 為 binding JSON 的絕對路徑。自訂安裝位置可設 `GREASE_TRAP_DATA_CLI`，指向本機已安裝的 `cli.mjs`。啟動器會登記工作樹、模式與 origin 的需求，核對回傳 host／port 後才就緒，停止時釋放自己的 lease。可用 Ctrl+C 停止，Node supervisor 可傳 IPC `shutdown`。每次啟動使用自己產生的暫存建置目錄，結束後刪除。

隔離驗證可用 `APP_ORIGIN` 改成其他 loopback 埠。兩模式使用依模式與埠命名的 host-only cookie，服務端再核對 session_mode。成功案件寫入會在同一交易記錄 `case_activity`，保留操作者、來源、issuer 及案件版次，既有案件原欄位保留。舊 Firebase 入口仍為 `npm run dev:local`，兩個產品各用原來的案件庫。

- Node.js 24 或更新版本
- npm
- Java 21 或更新版本：只有 Firestore Emulator、integration 與 E2E 需要

安裝：

```powershell
npm ci
```

使用 Firebase Emulator Suite 啟動本機環境：

```powershell
npm run dev:local
```

開啟 `http://localhost:1060/cases`。Emulator 使用 `demo-grease-trap`，不會連線或寫入任何正式 Firebase project。

### 已有本機 runtime 時

`dev:local` 預設使用 Auth `1061`、Firestore `1062`、Emulator UI `1063`、Hub `1064`、logging `1065` 與 Vite `1060`。若同專案的 Firebase Emulator Hub 已在執行，指令會重用 Auth／Firestore；本系統頁面也已在 `1060` 時，指令會回報既有網址並正常結束。若 Emulator 埠被占用，啟動器會從預設埠往後尋找可用埠，並輸出實際配置；Vite 維持使用 `1060`。若無法確認 `1060` 上的服務屬於本專案，指令會列出 PID 與程序名稱並停止，不會自動停止任何程序。

唯讀檢查埠號與服務：

```powershell
netstat -ano | Select-String ':(1060|1061|1062|1063|1064|1065)\s'
# 若 Auth 使用替代埠，將 1061 換成啟動器輸出的實際埠號。
Invoke-WebRequest http://127.0.0.1:1061/emulator/v1/projects/demo-grease-trap/config
Invoke-WebRequest http://127.0.0.1:1060/
```

若要重啟，先確認 PID 屬於本專案的 runtime，再明確停止該 process tree；不要直接終止未知或其他專案的行程。

## Firebase Web 設定

複製 `.env.example` 的欄位到 `.env.local`，填入新 Firebase Web App 的公開設定：

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
VITE_USE_FIREBASE_EMULATORS=false
```

Firebase Web config 不是秘密，但不得放入 service account、private key 或 Admin credential。

## 品質檢查

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run build
npm run test:e2e
git diff --check
```

`test:integration` 驗證 Firestore repository 與 Rules；`test:e2e` 以 Auth／Firestore Emulator 啟動 production static preview，並執行 1440、1024、390 viewport 流程。

E2E 在專案 `tmp/` 為每次執行建立獨立目錄。啟動器在停止該次服務後移除暫存建置、Emulator 設定和測試 PDF。Playwright 的報告及失敗證據留在該次 `tmp/e2e-report-<ID>/`，可開啟其中的 `report/index.html` 查看。

## Firebase 部署

只能建立本系統專用的新 Firebase project，不得使用既有 PDM 或 ProJED project。

正式環境：[https://jenfu-grease-trap-calculator.web.app](https://jenfu-grease-trap-calculator.web.app)

Firebase CLI 登入過期時，在互動終端執行 `npx firebase-tools login --reauth`，並由帳戶持有人在瀏覽器完成登入。工作紀錄只記登入是否成功，避免把原始登入輸出重導到日誌檔。

本輪設定目標：

- Project ID：`jenfu-grease-trap-calculator`
- Web App nickname：`grease-trap-static-web`
- Plan：Spark
- Firestore database：`(default)` / `asia-east1` / Production mode
- Storage、App Hosting：不建立

1. Firebase Console 啟用 Authentication 的 Anonymous provider。
2. 建立 Cloud Firestore database。
3. 建立 Web App 並設定 `.env.local`。
4. 確認 `.firebaserc` 指向 `jenfu-grease-trap-calculator`。
5. 先部署 Firestore Rules：`firebase deploy --only firestore:rules`。
6. 執行 `npm run build`。
7. 部署純靜態 Hosting：`firebase deploy --only hosting`。

`firebase.json` 的 Hosting public 目錄為 `dist`，所有應用路徑 rewrite 至 `/index.html`。系統已部署至獨立 Spark project `jenfu-grease-trap-calculator`；2026-09-22 發布 commit `2e1d261` 的 Rules／Hosting。未啟用 Blaze、Storage、Functions 或 App Hosting。

正式 Hosting 不提供 server runtime；報告 PDF 由瀏覽器列印視窗另存。`/api/report-pdf` 僅供 E2E 的本機 Vite preview 使用，不進入 production bundle。

## 文件

- [文件地圖](ai-doc/documentation_map.md)
- [專案總覽](ai-doc/project_overview.md)
- [功能與工程規格](ai-doc/specs/SPEC-001-functional-engineering.md)
- [UI／UX 規格](ai-doc/specs/SPEC-002-ui-ux.md)
- [驗證計畫](ai-doc/qa/QA-001-validation-plan.md)
- [ADR-009：Spark 純靜態 Firebase 架構](ai-doc/decisions/ADR-009-static-firebase-spark-spa.md)
- [ADR-010：直接產出正式報告](ai-doc/decisions/ADR-010-direct-formal-report-output.md)

### DEV-021 統一本機命令

`npm run dev:local -- solo` 沿既有 `local:host` 開啟單機 1071；`npm run dev:local -- joint` 沿 `local:host -- --integrated` 開啟整合 1070。兩者讀取既有私人 `.grease-local.env`，資料準備仍使用 `npm run local:prepare`，不另建立或重置案件庫。無參數 `npm run dev:local` 保留原 Firebase 1060～1065 入口。未知模式會直接拒絕。`npm run verify:dev-local` 驗 CLI 分派、子程序退出與 IPC 關閉，不啟動服務或資料庫。

既有本機庫若已由原 owner 建好 001／002 的四張表但沒有 App ledger，可明確執行 `npm run local:prepare -- --adopt-existing`。此選項只允許 loopback 本機庫，先比對從 disposable PostgreSQL 原 SQL 生成、綁定來源 SHA 的完整 schema 基準；欄位、型別、預設值、約束、索引、函式、owner、權限或 trigger 任一不同都拒絕。完全一致才記錄 `origin=adopted-existing` 與 `ADOPT_EXISTING` 採納收據，保留所有資料，不假稱重新執行舊 SQL，再走原 003／local forward migration。正常空庫使用原 `local:prepare`，正式流程不接受此選項。

舊版 `output/local-data/case-store.json` 可先用 `npm run local:import-json -- --source <absolute-json> --expected-sha256 <reviewed-sha256>` 唯讀預演，再於確認來源後明確加 `--apply`。工具只接受已綁定本機案件庫，沿原 managed lease 和 migrator 交易；整批預檢、衝突拒絕與 SAVEPOINT 保護，保留原 ID／群組／號碼／版次／時間／計算及完整來源 provenance，相同來源重送只讀回、不覆寫不同資料。原 JSON 永遠不改。先執行正常 `local:prepare` 安裝 `local/003_legacy_case_number_compatibility.sql`，兼容原 YYYYMMDD／六位尾碼並保留新 YYMMDD／兩位流水號；兩個號碼空間獨立，不為迎合新制重新編號。舊 schema 1.0 已簽發報告保存原 snapshot/hash、簽發者與時間，以唯讀歷史快照產生預覽，不虛構草稿匯出事件。
