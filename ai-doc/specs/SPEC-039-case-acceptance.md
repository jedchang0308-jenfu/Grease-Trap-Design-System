# DEV-039｜共用案件、報告與登入驗收

**責任**　油脂截留器依 [DEV-038／SPEC-004](SPEC-004-jenfu-platform-onboarding.md) 的單一使用資格與 [Session](../../server/auth/session.ts) 判定。保留合格同仁共用案件，建立者只供追溯。沒有本站授權的外部人員及未接 AI 能力僅驗拒絕，不因本案開通。

<a id="autonomy-p0"></a>

## 本站工作與驗收

**案件與報告**　[登入守衛](../../server/auth/session.ts) 在 `createSession` 比對受信交接與本人世代，`sessionActor` 依原順序鎖本人與工作階段，再以新查詢驗 `login_active_v1`（`portal`）。[案件入口](../../server/app.ts) 以 `caseAccess` 判權，舊分頁身分不符即拒絕。共用案件不加建立者限制。

本輪限文件與受影響回歸。核對既有服務身分的函式讀權，缺權不啟用。案件寫入、報告產製在原交易結束前重驗，舊連結領件視為新請求。登入失效或不明時不提交、不交付。僅本機 standalone 可用隔離流程，線上不得回退。

[七站分工與順序](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0) · [共同規則與授權決策](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#operating-decisions)

<a id="stg-prod-parity"></a>

<a id="on-demand-ai"></a>

| 核對項目 | 本站條件 |
| --- | --- |
| 環境 | 分別核對服務映像、靜態資產、登入和共用讀取路徑。兩位合格同仁均可讀同一案件及報告，無資格或已撤權者不得讀取。驗收前比對實際承接版與回復版，差異未證明等效時標記待驗。 |
| 續用與拒絕 | 只在登入行為改變時補驗續用及重登。外部看板資格不授案件權，改權生效後舊登入不得再匯出，重登不得恢復已撤權的舊憑證。報告產製失聯先查原結果，不重複建案。 |
| 身分 | 依 DEV-075 資格，TEST-01、03 具資格時可共用同案，TEST-04 及已撤權 TEST-05 不得讀取或匯出。不得增加建立者限制或 AI 能力。 |
| 原生權限 | 不新增角色目錄。驗深連結、案件 API、報告和舊匯出網址。無權不交付，未接外部及 AI 能力不暴露。 |

### 原生正反案例

本站依受測版遷移清單建立隔離庫。維護公告和回復檢查沿用該清單，驗證遷移完整時能解除公告、缺件時拒絕放行。備妥隔離案件、輸入條件、已知計算結果及報告版本。兩位有資格員工、無資格員工及已撤權者接 OrgMaster DEV-075 及 Platform 後，從 Portal、書籤、案件深連結與報告預覽進入。

- 合格甲建立並儲存，合格乙從清單開啟同一案件，核對計算結果、版次、報告及權限內修改後的重讀。不得新增建立者專屬限制。
- 無資格、過期、已撤權、外部未獲資格者即使持有案件 ID、舊分頁、匯出網址或舊會話，也不能從 [API](../../server/app.ts) 讀寫或取得報告。拒絕後版本及內容不變，合格乙仍可用。
- 未接 AI 時在 Platform 探索、來源、直接呼叫與舊工具重送均無本站業務能力或資料。登入中斷、維護及重複送出須保留輸入，未知結果先查回，恢復後不重複建立案件。

### 自動化與發布

- P1 將上述案例接到現有隔離驗證。計算或報告變更核對原輸入與結果，SSO、資格、檔案或雲端路由變更另以本人走非正式站。依[既有發布流程](../../scripts/dev038-release.mjs) 分列服務映像、靜態資產版本、回呼及設定。靜態產物使用其原生雜湊與路由核對，重建則補驗快取、直連及舊版回復。
- P2 以報告排版和案件資格兩種變更核對選測。回傳兩人共用結果、拒絕後版本和資產／服務對應，沒有受測的外部或 AI 正向能力不列為已通過。

[原測試版本與收據](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/73cff22fe86f29529de735765162b142fb666bbf/ai-doc/specs/SPEC-039-case-acceptance.md)
