# 油脂截留器｜交付進度

[依功能查規格](documentation_map.md) · [原始任務與證據](archived/README.md)

## Platform 版

<a id="acceptance-dev-039"></a>

- **[DEV-039　共用案件與報告](specs/SPEC-039-case-acceptance.md#autonomy-p0)**　驗中央有效性、共用案件及撤權後拒絕匯出。 [Platform DEV-026](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#owners) · [Git 歷史索引](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/3db15825624efe2b0b0e5a5e1d8a2e1b144aa263/ai-doc/dev_task.md)

- **DEV-038 接入與工作保護**　[登入與共用案件](specs/SPEC-004-jenfu-platform-onboarding.md)。正式登出和合法書籤已驗。正式站缺已保存的案件樣本，仍須以合法案件重讀，建案頁不計入。[隔離驗收與原條件](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L32-L41)。
- **DEV-038 發布與延期提醒**　[版本及回復條件](release/DEV-038-platform.md) · [原驗收與維護紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L7-L16)。正式與隔離環境分開認列。
- **DEV-021 本機登入**　[本機設定與權限](specs/platform-local.md) · [匯入、採納和啟動紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L18-L22)。

## 計算、查表與列印

[工作台規格](specs/calculation-workbench.md)。下列保留原受測版本及尚未驗證的範圍，舊站驗收不推及新版。

| 任務 | 已確認及待驗 | 依據 |
|---|---|---|
| DEV-037 選值與報告預覽 | Hosting 已部署，資產與路由通過。原指定案件不存在，資料載入仍待有效案件驗證 | [案例與原失敗](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L111-L164) |
| DEV-036 面積同步 | 實作完成，待驗預設同步、個別編輯與舊值保留 | [操作案例](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L165-L206) |
| DEV-035 查表說明 | 實作完成，待驗 T01、T03、T05 與手機版面 | [各欄查表](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L207-L238) |
| DEV-034 用水量參考表 | 入口完成，待驗 T03、T05 表格與選用類別 | [查表對應](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L239-L272) |
| DEV-033 比較列 | 本機畫面驗證完成 | [紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L76) |
| DEV-032 每日使用時間 | 已實作，帶入、切換類型、修改及計算仍待畫面驗證 | [檢查範圍](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L273-L300) |
| DEV-030 算法依據用語 | 已部署，保留當時驗證範圍 | [部署紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L301-L324) |
| DEV-029 歷史版本 | 依原任務列為已發版，適用舊站。新版案件查 DEV-038 | [任務](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L96) · [計畫](qa/QA-002-case-version-history.md) |
| DEV-011 真實案件平行試算 | 阻塞。需 3～5 個去識別案件、人工結果、來源假設與可接受差異 | [恢復條件](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L325-L329) |

## 舊案查詢

[DEV-028、024、023、022、021、012 交付紀錄](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L96-L102) · [早期完成與取消項目](https://github.com/jedchang0308-jenfu/Grease-Trap-Design-System/blob/d83acf4f916c0114da285670d656506bd8ffa064/ai-doc/dev_task.md#L331-L344)。仍需交付的缺口以原任務的驗收範圍為準。
