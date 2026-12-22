import { useCallback, useEffect, useRef, useState } from "react";
import {
  platformRequest,
  refreshListEvent,
} from "@/infrastructure/data/platform-api";
import type { CaseRecord } from "@/infrastructure/data/case-store";
import { Link } from "react-router-dom";
import { deleteCaseGroup, listCases } from "@/application/cases/repository";
import { toProblem } from "@/application/problem";
import { calculationModeDisplay } from "@/domain/rules/source-display";
import { RuntimeError, type UiProblem } from "@/ui/components/runtime-error";
import { StatusBadge } from "@/ui/components/status-badge";

type SummaryRow = Pick<
  CaseRecord,
  | "case_group_id"
  | "case_no"
  | "revision_no"
  | "version"
  | "customer"
  | "location"
  | "title"
  | "task_code"
  | "mode"
  | "lifecycle_status"
  | "calculation_status"
  | "updated_at"
>;
const platform = import.meta.env.VITE_APP_MODE === "platform";

const taskLabels: Record<string, string> = {
  T01_DINERS_TO_FLOW: "人數換算流量",
  T02_DINERS_TO_DESIGN: "人數規劃設計需求",
  T03_AREA_TO_FLOW: "面積換算流量",
  T04_AREA_TO_DESIGN: "面積規劃設計需求",
  T05_DESIGN_TO_DINERS_AND_AREA: "設備能力反推等效人數及面積上限",
  T06_EFFECTIVE_VOLUME_TO_FLOW: "依有效容積換算流量（算法 A）",
};

const modeLabels: Record<string, string> = {
  LEGACY_QV: calculationModeDisplay.LEGACY_QV.label,
  CURRENT_QG: calculationModeDisplay.CURRENT_QG.label,
  DUAL_COMPARISON: calculationModeDisplay.DUAL_COMPARISON.label,
};

export function CasesList() {
  const [items, setItems] = useState<SummaryRow[]>([]);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingCaseId, setDeletingCaseId] = useState<string | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  const previous = useRef<{ tag: string; value: SummaryRow[] } | undefined>(
    undefined,
  );
  const generation = useRef(0);
  const remoteSearch = platform ? "" : search;
  const remoteMode = platform ? "" : mode;
  const remoteStatus = platform ? "" : status;
  const load = useCallback(
    async (passive = false) => {
      const request = ++generation.current;
      setLoading(true);
      setProblem(null);
      try {
        let tag = "";
        const records = platform
          ? await platformRequest<SummaryRow[]>("/api/cases?view=summary-v1", {
              passive,
              previous: previous.current,
              onTag: (value) => {
                tag = value;
              },
            })
          : await listCases({
              search: remoteSearch,
              mode: remoteMode,
              status: remoteStatus,
            });
        if (
          request !== generation.current ||
          records === previous.current?.value
        )
          return;
        if (platform) previous.current = { tag, value: records };
        setItems(records);
      } catch (error) {
        if (request === generation.current)
          setProblem(toProblem(error, "案件載入未完成，請重試。"));
      } finally {
        if (request === generation.current) setLoading(false);
      }
    },
    [remoteMode, remoteSearch, remoteStatus],
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load(true);
    });
    const refresh = () => void load(true);
    if (platform) window.addEventListener(refreshListEvent, refresh);
    return () => {
      active = false;
      window.removeEventListener(refreshListEvent, refresh);
    };
  }, [load]);

  const term = search.toLocaleLowerCase("zh-Hant");
  const visible = platform
    ? items.filter(
        (item) =>
          (!term ||
            [item.customer, item.case_no, item.title].some((value) =>
              value.toLocaleLowerCase("zh-Hant").includes(term),
            )) &&
          (!mode || item.mode === mode) &&
          (!status ||
            item.lifecycle_status === status ||
            item.calculation_status === status),
      )
    : items;

  async function deleteCase(item: SummaryRow) {
    const displayTitle = item.title.trim() || item.case_no;
    if (
      item.lifecycle_status !== "DELETING" &&
      !window.confirm(
        `確定刪除案件「${displayTitle}」（${item.case_no}）？\n\n這會刪除案件的全部版本、計算結果與報告紀錄，且無法復原。`,
      )
    ) {
      return;
    }

    setDeletingCaseId(item.case_group_id);
    setProblem(null);
    try {
      await deleteCaseGroup(item.case_group_id, item.version);
      await load();
    } catch (error) {
      setProblem(toProblem(error, "案件刪除未完成，請重試。"));
    } finally {
      setDeletingCaseId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>案件清單</h1>
        </div>
        <div className="actions">
          <Link className="button primary" to="/cases/new">
            建立案件
          </Link>
        </div>
      </header>

      <section className="panel" aria-label="案件篩選與結果">
        <div className="toolbar">
          <div className="field">
            <label htmlFor="case-search">搜尋案件</label>
            <input
              id="case-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="案件編號、客戶或名稱"
            />
          </div>
          <div className="field">
            <label htmlFor="mode-filter">計算方法</label>
            <select
              id="mode-filter"
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              <option value="">所有</option>
              <option value="LEGACY_QV">
                {calculationModeDisplay.LEGACY_QV.label}
              </option>
              <option value="CURRENT_QG">
                {calculationModeDisplay.CURRENT_QG.label}
              </option>
              <option value="DUAL_COMPARISON">
                {calculationModeDisplay.DUAL_COMPARISON.label}
              </option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="status-filter">狀態</label>
            <select
              id="status-filter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">全部狀態</option>
              <option value="DRAFT">草稿</option>
              <option value="CALCULATED">已計算</option>
              <option value="REPORT_DRAFT">報告草稿</option>
              <option value="ISSUED">舊系統歷史</option>
              <option value="BLOCKED">待補資料</option>
            </select>
          </div>
        </div>

        {problem ? (
          <RuntimeError problem={problem} onRetry={() => void load()} />
        ) : null}
        {loading ? (
          <div className="state-banner" aria-live="polite">
            載入案件中…
          </div>
        ) : null}
        {!loading && !problem && visible.length === 0 ? (
          <div className="empty-state">
            <p>
              {items.length ? "沒有符合篩選條件的案件。" : "目前還沒有案件。"}
            </p>
          </div>
        ) : null}
        {!loading && !problem && visible.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table className="case-table">
              <thead>
                <tr>
                  <th>案件</th>
                  <th>客戶／地點</th>
                  <th>計算任務／模式</th>
                  <th>狀態</th>
                  <th>最後更新</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={`${item.case_group_id}-${item.revision_no}`}>
                    <td data-label="案件">
                      <Link
                        className="case-title"
                        to={`/cases/${item.case_group_id}`}
                      >
                        {item.title.trim() || item.case_no}
                      </Link>
                      <span className="case-meta">
                        {item.case_no}｜版本 {item.revision_no}
                      </span>
                      <Link
                        className="case-meta"
                        to={`/cases/${item.case_group_id}/history`}
                      >
                        查看歷史版本
                      </Link>
                    </td>
                    <td data-label="客戶／地點">
                      {item.customer.trim() || "未填客戶"}
                      <span className="case-meta">
                        {item.location.trim() || "未填地點"}
                      </span>
                    </td>
                    <td data-label="計算任務／模式">
                      {taskLabels[item.task_code] ?? item.task_code}
                      <span className="case-meta">
                        {modeLabels[item.mode] ?? item.mode}
                      </span>
                    </td>
                    <td data-label="狀態">
                      <StatusBadge
                        status={
                          item.calculation_status ?? item.lifecycle_status
                        }
                      />
                    </td>
                    <td data-label="最後更新">
                      {new Date(item.updated_at).toLocaleString("zh-TW", {
                        timeZone: "Asia/Taipei",
                      })}
                    </td>
                    <td data-label="操作">
                      {[
                        "ISSUED",
                        "SUPERSEDED",
                        "IN_REVIEW",
                        "REVIEWED",
                      ].includes(item.lifecycle_status) ? (
                        <span className="muted">歷史資料唯讀</span>
                      ) : (
                        <button
                          className="button danger compact"
                          type="button"
                          disabled={deletingCaseId === item.case_group_id}
                          onClick={() => void deleteCase(item)}
                        >
                          {deletingCaseId === item.case_group_id
                            ? "正在刪除…"
                            : item.lifecycle_status === "DELETING"
                              ? "繼續刪除"
                              : "刪除案件"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
