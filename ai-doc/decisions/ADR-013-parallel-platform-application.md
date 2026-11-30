# ADR-013｜Platform 版與 Firebase 版並行

**2026-11-30 · DEV-038 已定案。** 使用者選擇從 Jenfu Platform「其他」進入獨立新版。既有 Firebase 前端、後端及案件繼續供原使用者操作；切換日期另訂。

兩版共用計算公式、報告呈現與案件操作定義。傳統 `npm run build` 產生 `dist/`，沿原 Firebase 設定部署。新版 `npm run build:platform` 產生 `dist-platform/` 及 `dist-server/`，由獨立 Cloud Run 服務提供同源頁面與 API。服務以專用身分連線至同環境的 Cloud SQL PostgreSQL，在 `grease_trap_core` 保存案件、歷史與工作階段。Portal 及 OrgMaster 僅使用具版本的公開契約。

新版資料從空白開始。兩邊各自分配案件編號，跨系統引用案件須保留來源網址與案件群組 ID。舊 Firebase 匿名 UID 及歷史紀錄留在舊系統；新版的建立人來自已驗證的 Principal。OrgMaster 明示授予應用資格的人可操作所有新版案件及報告，撤權後舊工作階段失效。

現行 HD-04～HD-07 與 HD-09 繼續適用於舊版。新版新增運行成本及維護責任由本應用承擔。回復新版時收回或停用 Portal 入口並沿新服務發布流程回復，保全新版資料與原 Firebase 服務。[接入與驗收契約](../specs/SPEC-004-jenfu-platform-onboarding.md)
