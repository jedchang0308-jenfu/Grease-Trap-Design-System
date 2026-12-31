# DEV-038｜維護通知、發布與回復

[接入及連線限制](../specs/SPEC-004-jenfu-platform-onboarding.md#seven-site-capacity) · [交付判定](../dev_task.md)

## 七筆帳本後的版本

- DEV-038 預告收起與延期提醒沿用 [#32 發布結果](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/32#issuecomment-7924014948) 的 26d2745e72e8 與相同 Job 摘要。使用 `scheduleReleasePlanner(commit, digest)` 依原流程只核對七筆、不執行遷移。收起只對該次預告生效，不會消除停寫提示。

- [正式七筆基線](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/pull/31#issuecomment-7923147149) 為 f499f505e80d。後續時差修正以 clockReleasePlanner 綁定現役程式與 Job，原步驟排空後只允許 bind、inspect，禁止再次遷移。七筆都符合才可進候選。狀態更新時間容忍裝置慢兩秒，不放寬到期。

## 維護預告與中斷處理

以下 001–004 升至 007 的步驟僅適用首次升級。七筆已相符的環境不重做遷移。

- 沿用 [原站流程](../reports/DEV-038-shared-sso-20261211.md)，主控核對共用容量及排程。以合併 SHA 和對應 Linux AMD64 建置收據的 sha256 摘要建立 `dev025Planner(commit, digest)`。原修訂固定 app-4c3f9ab3，原 Job 固定 9ddc4b2e。逐步重讀，禁止保存環境或重送結果不明的操作。
  - 維護排空後 bind 同一映像。只允許 001–004 匹配且僅待 005–007 時遷移。最新 inspect 須七筆相符、無待辦才可 stage、promote、verify。回復只還原流量，保留新表及 Job，先查明未決命令及原版寫入相容性。首輪舊規劃器誤用七筆，已將四筆規則限定歷史映像。發布規劃九項隔離通過，含舊帳本拒絕、排空、切換及回復。
  - 首次升級前原版沒有公告來源。後續發布由原站核對已審合併版本、現役 Job 身分與映像、可用容量和獨佔時段。僅原遷移 Job 單次覆寫參數，預設仍為 inspect。先以 `notice <合併完整SHA> read` 讀回 revision，再以相同前兩參數接 `schedule <revision> <UUIDv4> all <開始> <結束>`。時間用 UTC ISO 毫秒，至少預留一輪前景刷新。延期改用 extend，取消用 `cancel <revision> <原UUID>`。每次核對原站公開狀態，結果不明先 read，禁止盲重送。容器只用 Dockerfile 公開模式，不複製環境檔。
