# 油脂截留器｜功能與規格

[任務與待驗項](dev_task.md) · [本機操作](../README.md) · [歷史查詢](archived/README.md)

## 選擇計算方式與輸出報告

- [算法 A、算法 B 與設計處理水量](specs/SPEC-001-functional-engineering.md#4-計算契約) · [雙軌隔離](decisions/ADR-001-dual-track-first-class.md) · [單軌有效判定](decisions/ADR-002-one-valid-track-release.md)
- [操作介面與案件清單](specs/SPEC-002-ui-ux.md#4-案件清單) · [選值、查表、面積同步與預覽](specs/calculation-workbench.md)
- [容積換算流量](decisions/ADR-011-effective-volume-to-flow-task.md) · [正式報告輸出](decisions/ADR-010-direct-formal-report-output.md) · [排除型號與證書匹配](decisions/ADR-004-exclude-product-certificate-matching.md)

## 保存、重讀與權限

- [案件歷史版本與唯讀查看](specs/SPEC-003-case-version-history.md#3-product-contract) · [版次與交易](decisions/ADR-012-immutable-case-revision-subcollection.md) · [驗收計畫](qa/QA-002-case-version-history.md)
- [共用案件、報告與撤權](specs/SPEC-039-case-acceptance.md#autonomy-p0) · [Platform 登入與案件讀取](specs/SPEC-004-jenfu-platform-onboarding.md#cases-login-health) · [單一目標交接](specs/SPEC-004-jenfu-platform-onboarding.md#shared-target-sso)
- [新舊站與資料歸屬](decisions/ADR-013-parallel-platform-application.md) · [舊站靜態架構](decisions/ADR-009-static-firebase-spark-spa.md) · [舊站總覽](project_overview.md)

## 開發、驗收與維運

- [本機與整合環境](specs/platform-local.md) · [發布、排空與回復](release/DEV-038-platform.md) · [登入驗證](reports/DEV-038-shared-sso-20261211.md) · [登出驗證](reports/DEV-038-native-logout-20261212.md)
- [驗證基線](qa/QA-001-validation-plan.md) · [靜態版查證](qc/QC-001-local-acceptance.md) · [決策沿革](decisions/) · [產品取捨原文](archived/README.md)
