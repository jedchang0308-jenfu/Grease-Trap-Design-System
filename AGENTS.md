# 油脂截留器計算系統 工作指引

按業務操作查[文件地圖](ai-doc/documentation_map.md)，交接從[任務與待驗項](ai-doc/dev_task.md)開始。先辨識 Platform 版或既有 Firebase 版，分別核對資料來源與發布證據。

- 新增或修改業務功能時，遵循 [Jenfu-Platform AI 操作設計原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/contracts/ai-app/v1/README.md#design-principles-for-ai-operations)，確保資訊充分、結果可靠、設計精簡，沿用原生業務規則與權限，避免重複控制。
- [七站共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#architecture-principles)統一架構、角色、環境等效、按影響驗收及雲端維運。[DEV-039 本站任務](ai-doc/specs/SPEC-039-case-acceptance.md#autonomy-p0)沿用原生判權、發布及回復流程。開發與驗證按影響套用[測試帳號指派與回收規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#fixed-test-accounts)。
