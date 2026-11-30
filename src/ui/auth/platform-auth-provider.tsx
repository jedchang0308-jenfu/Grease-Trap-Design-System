import { useEffect, useState, type ReactNode } from "react";

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "login" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [displayName, setDisplayName] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function loadSession() {
      const result = await fetch("/api/auth/session", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (result.status === 401) {
        setState("login");
        return;
      }
      if (!result.ok) throw new Error();
      const { actor } = (await result.json()) as {
        actor: { id: string; displayName: string };
      };
      if (!actor?.id || !actor.displayName) throw new Error();
      if (!controller.signal.aborted) {
        setDisplayName(actor.displayName);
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
  if (state === "loading")
    return <div role="status">確認 Platform 登入狀態中…</div>;
  if (state === "login") {
    const destination = encodeURIComponent(window.location.pathname);
    return (
      <a
        className="button primary"
        href={`/api/auth/jenfu-sso/start?returnTo=${destination}`}
      >
        使用 Jenfu Platform 登入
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
      {children}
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
