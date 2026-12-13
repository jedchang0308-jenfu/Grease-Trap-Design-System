import { lazy, Suspense, useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useParams,
} from "react-router-dom";
import { AuthProvider } from "@/ui/auth/auth-provider";
import { CasesList } from "@/ui/cases/cases-list";

// A deep link should start its data read as soon as the module arrives.
// Waiting for a second Suspense reveal after auth delayed this by ~300 ms.
function CaseWorkbench({ caseId }: { caseId: string }) {
  const [Workbench, setWorkbench] =
    useState<typeof import("@/ui/cases/case-workbench").CaseWorkbench>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void import("@/ui/cases/case-workbench").then(
      (module) => {
        if (active) setWorkbench(() => module.CaseWorkbench);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (failed)
    return (
      <button onClick={() => window.location.reload()}>重新載入案件</button>
    );
  return Workbench ? (
    <Workbench key={caseId} caseId={caseId} />
  ) : (
    <div role="status">載入案件中…</div>
  );
}
const CaseHistoryDetail = lazy(() =>
  import("@/ui/cases/case-history-detail").then((m) => ({
    default: m.CaseHistoryDetail,
  })),
);
const CaseHistoryList = lazy(() =>
  import("@/ui/cases/case-history-list").then((m) => ({
    default: m.CaseHistoryList,
  })),
);
const NewCaseWizard = lazy(() =>
  import("@/ui/cases/new-case-wizard").then((m) => ({
    default: m.NewCaseWizard,
  })),
);
const ReportPreview = lazy(() =>
  import("@/ui/report/report-preview").then((m) => ({
    default: m.ReportPreview,
  })),
);
const RulesList = lazy(() =>
  import("@/ui/rules/rules-list").then((m) => ({ default: m.RulesList })),
);

function CaseRoute({
  report = false,
  history = false,
  historicalReport = false,
}: {
  report?: boolean;
  history?: boolean;
  historicalReport?: boolean;
}) {
  const { id, revisionNo } = useParams<{ id: string; revisionNo: string }>();
  if (!id) return <Navigate to="/cases" replace />;
  if (historicalReport) {
    const parsedRevisionNo = Number(revisionNo);
    if (!Number.isInteger(parsedRevisionNo) || parsedRevisionNo < 1) {
      return <NotFound />;
    }
    return <ReportPreview caseId={id} revisionNo={parsedRevisionNo} />;
  }
  if (history) {
    if (!revisionNo) return <CaseHistoryList caseId={id} />;
    const parsedRevisionNo = Number(revisionNo);
    if (!Number.isInteger(parsedRevisionNo) || parsedRevisionNo < 1) {
      return <NotFound />;
    }
    return <CaseHistoryDetail caseId={id} revisionNo={parsedRevisionNo} />;
  }
  return report ? <ReportPreview caseId={id} /> : <CaseWorkbench caseId={id} />;
}

function NotFound() {
  return (
    <div className="page">
      <div className="empty-state">
        <h1>找不到這個頁面</h1>
        <Link className="button primary" to="/cases">
          返回案件清單
        </Link>
      </div>
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <a className="skip-link" href="#main-content">
        跳至主要內容
      </a>
      <header className="app-header">
        <Link className="brand" to="/cases">
          油脂截留器計算系統
        </Link>
        <nav className="app-nav" aria-label="主要導覽">
          <Link to="/cases">案件</Link>
          <Link to="/rules">參考文件</Link>
        </nav>
      </header>
      <main id="main-content">
        <AuthProvider>
          <Suspense fallback={<div role="status">載入頁面中…</div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/cases" replace />} />
              <Route path="/cases" element={<CasesList />} />
              <Route path="/cases/new" element={<NewCaseWizard />} />
              <Route
                path="/cases/:id/history"
                element={<CaseRoute history />}
              />
              <Route
                path="/cases/:id/history/:revisionNo/report"
                element={<CaseRoute historicalReport />}
              />
              <Route
                path="/cases/:id/history/:revisionNo"
                element={<CaseRoute history />}
              />
              <Route path="/cases/:id/report" element={<CaseRoute report />} />
              <Route path="/cases/:id" element={<CaseRoute />} />
              <Route path="/rules" element={<RulesList />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </main>
    </BrowserRouter>
  );
}
