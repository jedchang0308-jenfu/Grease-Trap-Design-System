import { useEffect, useState, type ReactNode } from "react";

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "login" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [standalone, setStandalone] = useState(false);
  const [caseAccess, setCaseAccess] = useState(true);
  const [displayName, setDisplayName] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function loadSession() {
      const result = await fetch("/api/auth/session", {
        cache: "no-store",
        signal: controller.signal,
      });
      setStandalone(result.headers.get("X-Grease-Login-Mode") === "standalone");
      if (result.status === 401) {
        setState("login");
        return;
      }
      if (!result.ok) throw new Error();
      const { actor } = (await result.json()) as {
        actor: { id: string; displayName: string; caseAccess: boolean };
      };
      if (!actor?.id || !actor.displayName) throw new Error();
      if (!controller.signal.aborted) {
        setDisplayName(actor.displayName);
        setCaseAccess(actor.caseAccess);
        setState("ready");
      }
    }
    void loadSession().catch(() => {
      if (!controller.signal.aborted) {
        setState("error");
      }
    });
    return () => controller.abort();
  }, [attempt]);
  if (state === "loading") return <div role="status">確認登入狀態中…</div>;
  if (state === "login") {
    const destination = encodeURIComponent(window.location.pathname);
    return (
      <a
        className="button primary"
        href={`${standalone ? "/login" : "/api/auth/jenfu-sso/start"}?returnTo=${destination}`}
      >
        {standalone ? "選擇本機測試身分" : "使用 Jenfu Platform 登入"}
      </a>
    );
  }
  if (state === "error")
    return (
      <button
        onClick={() => {
          setState("loading");
          setAttempt((n) => n + 1);
        }}
      >
        連線未完成，重新連線
      </button>
    );
  return (
    <>
      {caseAccess ? (
        children
      ) : (
        <p role="status">需要油脂截留器應用資格才能處理案件。</p>
      )}
      {standalone && (
        <a
          href={
            "/login?returnTo=" + encodeURIComponent(window.location.pathname)
          }
        >
          切換測試身分
        </a>
      )}
      <form
        className="platform-session-controls"
        method="post"
        action="/api/auth/logout"
      >
        <span>{displayName}</span>
        <button type="submit">登出本系統</button>
      </form>
    </>
  );
}
