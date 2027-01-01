const statusLabels: Record<string, [string, string?]> = {
  DRAFT: ["草稿"],
  INPUT_READY: ["待計算"],
  CALCULATED: ["已計算", "success"],
  REPORT_DRAFT: ["報告草稿", "success"],
  DRAFT_EXPORTED: ["草稿已匯出", "success"],
  IN_REVIEW: ["舊狀態：可匯出草稿", "success"],
  REVIEWED: ["舊狀態：可匯出草稿", "success"],
  ISSUED: ["舊系統歷史（唯讀）"],
  SUPERSEDED: ["已被新版取代"],
  COMPLETE: ["計算完成", "success"],
  COMPLETE_WITH_REMINDER: ["單軌完成，可匯出草稿", "warning"],
  BLOCKED: ["待補資料", "danger"],
  CALCULATED_TRACK: ["已完成"],
  INSUFFICIENT_DATA: ["資料不足", "warning"],
  INVALID: ["輸入不成立", "danger"],
  ERROR: ["未完成", "danger"],
  DELETING: ["刪除未完成", "danger"],
  ACTIVE: ["使用中", "success"],
  HISTORICAL: ["參考來源", "warning"],
};

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const value = status ?? "DRAFT";
  const badge = statusLabels[value];
  return (
    <span className={`status-badge ${badge?.[1] ?? ""}`}>
      {Array.isArray(badge) ? badge[0] : (badge ?? value)}
    </span>
  );
}
