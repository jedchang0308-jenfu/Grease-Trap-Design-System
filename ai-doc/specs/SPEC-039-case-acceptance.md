# DEV-039｜共用案件、報告與登入驗收

2026-12-23 · [Platform DEV-026 分工與相依](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#sequence)／[共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)。規劃已核定，本任務實作與驗收待辦。

**責任**　油脂截留器依 [DEV-038／SPEC-004](SPEC-004-jenfu-platform-onboarding.md) 的單一使用資格與 [Session](../../server/auth/session.ts) 判定。保留合格同仁共用案件，建立者只供追溯。沒有本站授權的外部人員及未接 AI 能力僅驗拒絕，不因本案開通。

<a id="autonomy-p0"></a>

## P0　依操作縮減相依（待驗收）

依[共同架構原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#architecture-principles)與[Platform 分工](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0)執行。保留合格同仁共用案件與報告的原生權限。無關站點不可用時，既有合格者仍能讀取，無資格或已撤權者不可讀。未接入的外部、AI 入口及工具不暴露，不因其他站新增角色或同意而取得權限。

<a id="stg-prod-parity"></a>

### STG 與 PROD 功能等效（待落實）

依 [共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#stg-prod-parity)與 [Platform DEV-026](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#parity-p0)，本站兩個環境共用部署定義，分別注入環境參數，沿既有流程自動比對生效設定與產物。

核對登入、單一使用資格、共用案件及報告讀取路徑，分別核對服務映像與靜態資產版本。沿用隔離案例，兩位合格同仁可讀同一案件及報告，不依建立者限縮。無資格或撤權後舊工作階段須拒絕，未接 AI 與外部能力不得暴露。若現有環境無法代表待發布行為，標示該項待驗，保留本站獨立發布流程。

<a id="on-demand-ai"></a>
### 2026-12-26　共用案件按需驗收

依 [Platform DEV-023 按需判定](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-023-unified-ai-access.md#on-demand-ai) 及 [AI 與真人同進同出](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#ai-follows-human)。本輪為核定工作，未舉證項維持待驗。

僅在共同登入行為受影響時，以兩位合格同仁驗共用案件及報告，無資格或撤權後拒絕，重新登入不恢復撤銷前的舊憑證。

外部看板授權不能取得案件或報告，AI 工具清單不暴露未接入能力。維持原生共用資格。本輪交付文件及相關回歸，不新增入口或因文件重新部署。

## P0 · 原生正反案例

先備隔離案件、輸入條件、已知計算結果及報告版本。兩位有資格員工、無資格員工及已撤權者接 OrgMaster DEV-075 及 Platform 後，從 Portal、書籤、案件深連結與報告預覽進入。

- 合格甲建立並儲存，合格乙從清單開啟同一案件，核對計算結果、版次、報告及權限內修改後的重讀。不得新增建立者專屬限制。
- 無資格、過期、已撤權、外部未獲資格者即使持有案件 ID、舊分頁、匯出網址或舊會話，也不能從 [API](../../server/app.ts) 讀寫或取得報告。拒絕後版本及內容不變，合格乙仍可用。
- 未接 AI 時在 Platform 探索、來源、直接呼叫與舊工具重送均無本站業務能力或資料。登入中斷、維護及重複送出須保留輸入，未知結果先查回，恢復後不重複建立案件。

## P1–P2 · 自動化與發布

- P1 將上述案例接到現有隔離驗證。計算或報告變更核對原輸入與結果，SSO、資格、檔案或雲端路由變更另以本人走非正式站。依[既有發布流程](../../scripts/dev038-release.mjs) 分列服務映像、靜態資產版本、回呼及設定。靜態產物使用其原生雜湊與路由核對，重建則補驗快取、直連及舊版回復。
- P2 以報告排版和案件資格兩種變更核對選測。回傳兩人共用結果、拒絕後版本和資產／服務對應，沒有受測的外部或 AI 正向能力不列為已通過。

## 固定測試帳號驗收（待驗）

依 [Platform 五帳號共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#fixed-test-accounts) 與 DEV-026 交接。P1 依 DEV-075 資格，TEST-01、03 具資格時可共用同案，TEST-04 及已撤權 TEST-05 不得讀取或匯出。不得增加建立者限制或 AI 能力。 回報版本、環境、代號、成功與拒絕及回收結果。正式身分未證隔離不啟用。

## 2026-12-26 按需換證隔離驗收

本站 e1e3b1d，Platform da00f868、OrgMaster 9d8fdfa3。dev026-local-regression.mjs 本站 14 項全數通過。單元測試 99 項通過。另以全新本機 PostgreSQL 18、PLATFORM_BROWSER_TEST=true 執行 platform-cases.pg 與 platform-session.pg，15/15，涵蓋雙人共用、報告、舊工作階段失效與原生登出。叢集已停並移除。合成同仁不等於指定 STG 員工，未增加 AI 入口。


## [角色單次發布與驗收](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#role-authority)

維持單一使用資格與合格同仁共用案件。驗撤權拒絕及未支援工具不暴露，不引入角色目錄。
