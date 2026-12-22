import { fromPlatformLaunch, requestPlatformLogout } from "./platformLogout";
import { OperationNotice } from "./operation-notice";
import { NewCaseRecovery } from "./new-case-recovery";
import type { NewCaseDraft } from "../cases/new-case-wizard";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  bindPlatformActor,
  holdWrites,
  pendingHold,
  readyForWrites,
  validServicePhase,
  resumeWrites,
  checkSessionEvent,
  refreshListEvent,
} from "@/infrastructure/data/platform-api";

interface Actor {
  id: string;
  displayName: string;
  issuer?: string | null;
  source?: string;
  caseAccess: boolean;
  expiresAt: string | null;
}

// Keep the complete identity in memory. A principal ID alone can outlive
// an employee link or a change of login source.
function ownerKey(actor: Actor) {
  return JSON.stringify([
    actor.id,
    actor.displayName,
    actor.source,
    actor.issuer,
  ]);
}

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "login" | "error">(
    "loading",
  );
  const capture = useRef<NewCaseDraft | null>(null);
  const [restored, setRestored] = useState<NewCaseDraft | null>(null);
  const [awaitingLogin, setAwaitingLogin] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [actor, setActor] = useState<Actor | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [schedule, setSchedule] = useState<{ key: string; message: string }>();
  const [dismissed, setDismissed] = useState(dismissedSchedule);
  useEffect(() => {
    let pending: AbortController | undefined;
    let expiry: number | undefined;
    async function read() {
      pending?.abort();
      if (document.hidden) return;
      const request = new AbortController();
      pending = request;
      const generation = pendingHold();
      try {
        const response = await fetch("/api/service-status", {
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        });
        const raw = await response.text();
        const data =
          response.status === 503 && raw.trim() === "系統維護中，請稍後再試。"
            ? { code: "SERVICE_MAINTENANCE" }
            : JSON.parse(raw);
        // A session or write may have entered a new hold during this read.
        if (request.signal.aborted || generation !== pendingHold()) return;
        if (response.status === 503 && data.code === "SERVICE_MAINTENANCE") {
          setSchedule(undefined);
          holdWrites();
          window.dispatchEvent(new Event(checkSessionEvent));
          return;
        }
        if (
          !response.ok ||
          data.version !== 1 ||
          typeof data.eventId !== "string" ||
          !data.eventId.trim() ||
          !(Date.parse(data.updatedAt) <= Date.now() + 2000) ||
          !(Date.parse(data.updatedAt) < Date.parse(data.expiresAt)) ||
          !(Date.parse(data.expiresAt) > Date.now())
        )
          return;
        if (validServicePhase(response.status, data, Date.now(), true)) {
          setSchedule(undefined);
          holdWrites();
          window.dispatchEvent(new Event(checkSessionEvent));
          return;
        }
        if (readyForWrites(response.status, data)) {
          setSchedule(undefined);
          if (pendingHold()) window.dispatchEvent(new Event(checkSessionEvent));
        }
        if (
          data.state === "scheduled" &&
          ["all", "writes"].includes(data.scope) &&
          Date.parse(data.startsAt) > Date.now() &&
          Date.parse(data.startsAt) < Date.parse(data.expiresAt)
        ) {
          setSchedule({
            key: JSON.stringify([
              data.eventId,
              data.scope,
              data.startsAt,
              data.updatedAt,
            ]),
            message:
              (data.scope === "writes" ? "預計暫停寫入" : "預計更新系統") +
              "（" +
              new Date(data.startsAt).toLocaleString("zh-TW") +
              "），請先儲存工作。",
          });
          window.clearTimeout(expiry);
          expiry = window.setTimeout(
            () => setSchedule(undefined),
            Date.parse(data.startsAt) - Date.now(),
          );
        }
      } catch {
        /* The session check owns visibility and denial. */
      }
    }
    void read();
    const timer = window.setInterval(read, 60000);
    document.addEventListener("visibilitychange", read);
    const suspend = () => pending?.abort();
    window.addEventListener("offline", suspend);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("online", read);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      window.clearTimeout(expiry);
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("offline", suspend);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("online", read);
    };
  }, []);
  useEffect(() => {
    let current: Actor | null | undefined;
    let saved: { owner: Actor; draft: NewCaseDraft } | undefined;
    let pending: AbortController | undefined;
    let expiry: number | undefined;
    let retry: number | undefined;
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("grease-session")
        : null;
    async function check(refresh = true, silent = false, passive = true) {
      if (pending || document.hidden) return;
      const request = new AbortController();
      window.clearTimeout(retry);
      pending = request;
      if (!silent) setState("loading");
      let delay = 15000;
      let holding = false;
      try {
        const generation = pendingHold();
        let proof: unknown;
        if (generation) {
          try {
            const status = await fetch("/api/service-status", {
              credentials: "omit",
              cache: "no-store",
              redirect: "error",
              signal: AbortSignal.any([
                request.signal,
                AbortSignal.timeout(8000),
              ]),
            });
            if (
              status.status === 200 &&
              status.headers.get("content-type")?.split(";")[0] ===
                "application/json"
            )
              proof = await status.json();
          } catch {
            /* Still check for authoritative revocation. */
          }
        }
        const headers = new Headers({ Accept: "application/json" });
        if (passive || generation) headers.set("X-Jenfu-Session-Probe", "1");
        const result = await fetch("/api/auth/session", {
          cache: "no-store",
          headers,
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
        });
        if (result.status === 503) {
          const text = await result.text();
          holding =
            text.trim() === "系統維護中，請稍後再試。" ||
            (result.headers
              .get("content-type")
              ?.startsWith("application/json") === true &&
              JSON.parse(text)?.code === "SERVICE_MAINTENANCE");
          const seconds = Number(result.headers.get("retry-after"));
          if (holding && !request.signal.aborted) holdWrites();
          if (seconds > 0 && Number.isSafeInteger(seconds))
            delay = Math.min(seconds * 1000, 2147483647);
          throw new Error();
        }
        if (
          !result.ok &&
          (result.status !== 401 || (await result.json()).code !== "HTTP_401")
        )
          throw new Error();
        const next: Actor | null =
          result.status === 401 ? null : (await result.json()).actor;
        if (
          result.ok &&
          (!next?.id ||
            !next.displayName ||
            typeof next.caseAccess !== "boolean")
        )
          throw new Error();
        if (request.signal.aborted) return;
        const standaloneLogin =
          result.headers.get("X-Grease-Login-Mode") === "standalone";
        if (
          current === undefined &&
          result.status === 401 &&
          !standaloneLogin &&
          fromPlatformLaunch()
        ) {
          window.location.assign(
            "/api/auth/jenfu-sso/start?returnTo=" +
              encodeURIComponent(window.location.pathname),
          );
          return;
        }
        if (
          saved &&
          next &&
          (ownerKey(next) !== ownerKey(saved.owner) ||
            !next.caseAccess ||
            standaloneLogin ||
            window.location.pathname !== "/cases/new")
        ) {
          saved = undefined;
          setAwaitingLogin(false);
        }
        if (next && generation) resumeWrites(generation, proof);
        const partial =
          !!generation &&
          pendingHold() === generation &&
          validServicePhase(200, proof, Date.now(), true);
        if (next && pendingHold() && !partial) {
          if (
            current &&
            (ownerKey(current) !== ownerKey(next) ||
              current.caseAccess !== next.caseAccess)
          ) {
            current = null;
            bindPlatformActor("");
            setActor(null);
          }
          throw new Error("STATUS_NOT_READY");
        }
        if (
          !next &&
          current &&
          !standaloneLogin &&
          current.caseAccess &&
          current.expiresAt &&
          Date.parse(current.expiresAt) <= Date.now() &&
          capture.current &&
          window.location.pathname === "/cases/new"
        ) {
          saved = { owner: current, draft: capture.current };
        }
        setRestored(next && saved ? saved.draft : null);
        if (next) saved = undefined;
        setAwaitingLogin(Boolean(saved));
        const same =
          current &&
          next &&
          ownerKey(current) === ownerKey(next) &&
          current.caseAccess === next.caseAccess;
        if (current === undefined || current?.id !== next?.id)
          channel?.postMessage(next?.id ?? null);
        current = next;
        bindPlatformActor(next?.id ?? "");
        setActor(next);
        setReadOnly(partial);
        setMaintenance(false);
        setStandalone(standaloneLogin);
        setState(next ? "ready" : "login");
        window.clearTimeout(expiry);
        if (next?.expiresAt)
          expiry = window.setTimeout(
            recheck,
            Math.max(1000, Date.parse(next.expiresAt) - Date.now()),
          );
        if (same && refresh) window.dispatchEvent(new Event(refreshListEvent));
      } catch {
        if (!request.signal.aborted) {
          setMaintenance(holding || !!pendingHold());
          setState("error");
          retry = window.setTimeout(recheck, delay);
        }
      } finally {
        if (pending === request) pending = undefined;
      }
    }
    function hide() {
      window.clearTimeout(retry);
      pending?.abort();
      pending = undefined;
      setState("loading");
    }
    function recheck() {
      void check();
    }
    function visibility() {
      if (document.hidden) hide();
      else recheck();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) recheck();
    }
    if (channel)
      channel.onmessage = (event) => {
        if (saved && event.data !== saved.owner.id) {
          saved = undefined;
          setAwaitingLogin(false);
        }
        if (current === undefined || event.data !== (current?.id ?? null)) {
          hide();
          recheck();
        }
      };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    const followTimer =
      window.location.origin ===
      "https://grease-trap-prod-9536592944.asia-east1.run.app"
        ? window.setInterval(() => {
            if (current && !document.hidden && !pending)
              void check(false, true);
          }, 15000)
        : undefined;
    const denied = () => {
      if (pendingHold()) hide();
      void check(false);
    };
    window.addEventListener(checkSessionEvent, denied);
    window.addEventListener("grease:retry", recheck);
    const offline = () => {
      window.clearTimeout(retry);
      pending?.abort();
      pending = undefined;
      setState("error");
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", recheck);
    let active = true;
    queueMicrotask(() => {
      if (!active || current !== undefined) return;
      let returning = true;
      try {
        returning =
          Date.now() - Number(sessionStorage.getItem("grease.hold.return")) <
          60000;
      } catch {
        /* Treat unavailable storage as a passive visit. */
      }
      void check(true, false, returning);
    });
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.clearTimeout(expiry);
      pending?.abort();
      channel?.close();
      document.removeEventListener("visibilitychange", visibility);
      window.clearInterval(followTimer);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener(checkSessionEvent, denied);
      window.removeEventListener("grease:retry", recheck);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", recheck);
    };
  }, []);
  if (state === "login") {
    if (awaitingLogin)
      return (
        <section role="status">
          <p>
            登入已失效，未送出的案件暫留在這個分頁。請另開分頁登入，再回來確認。
          </p>
          <a
            className="button primary"
            href="/api/auth/jenfu-sso/start?returnTo=%2Fcases"
            target="_blank"
            rel="noopener noreferrer"
          >
            另開分頁登入
          </a>
          <button
            onClick={() => window.dispatchEvent(new Event("grease:retry"))}
          >
            已登入，重新確認
          </button>
        </section>
      );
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
  return (
    <>
      {readOnly && state === "ready" && (
        <aside role="status">目前僅開放查詢，暫停儲存。請保留本頁。</aside>
      )}
      {schedule && state === "ready" && dismissed !== schedule.key && (
        <aside role="status">
          {schedule.message}
          <button
            type="button"
            aria-label="關閉維護預告"
            title="關閉維護預告"
            onClick={() => {
              rememberDismissal(schedule.key);
              setDismissed(schedule.key);
            }}
          >
            ×
          </button>
        </aside>
      )}
      {state === "loading" && <div role="status">確認登入狀態中…</div>}
      {state === "error" && (
        <section role="status">
          <p>
            {maintenance
              ? "系統更新中，恢復後會自動確認原登入。"
              : "暫時無法確認登入狀態，正在重新連線。"}
          </p>
          <p>請保留此頁面，已送出的案件請勿重複送出。</p>
          <button
            onClick={() => window.dispatchEvent(new Event("grease:retry"))}
          >
            連線未完成，重新連線
          </button>
        </section>
      )}
      {actor && (
        <div key={ownerKey(actor)} hidden={state !== "ready"}>
          {actor.caseAccess && <OperationNotice actor={actor.id} />}
          {actor.caseAccess ? (
            <NewCaseRecovery.Provider
              value={{ capture, restored, consumed: () => setRestored(null) }}
            >
              {children}
            </NewCaseRecovery.Provider>
          ) : (
            <p role="status">需要油脂截留器應用資格才能處理案件。</p>
          )}
          {standalone && (
            <a
              href={
                "/login?returnTo=" +
                encodeURIComponent(window.location.pathname)
              }
            >
              切換測試身分
            </a>
          )}
          <form
            className="platform-session-controls"
            method="post"
            action="/api/auth/logout"
            onSubmit={(event) => {
              if (!standalone && requestPlatformLogout())
                event.preventDefault();
            }}
          >
            <span>{actor.displayName}</span>
            <button type="submit">登出</button>
          </form>
        </div>
      )}
    </>
  );
}

const dismissalKey = "jenfu.grease.dismissedSchedule.v1";
function dismissedSchedule() {
  try {
    return window.localStorage.getItem(dismissalKey) ?? "";
  } catch {
    return "";
  }
}
function rememberDismissal(key: string) {
  try {
    window.localStorage.setItem(dismissalKey, key);
  } catch {
    /* Storage is optional. Keep the page-local dismissal. */
  }
}
