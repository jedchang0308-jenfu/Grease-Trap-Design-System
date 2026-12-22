import { AppProblem, type ProblemDetails } from "@/application/problem";

let actorHeader = "";
let holdGeneration = 0;
let released = 0;
export const pendingHold = () =>
  holdGeneration === released ? 0 : holdGeneration;
export function holdWrites() {
  ++holdGeneration;
}
export function resumeWrites(
  generation: number,
  proof: unknown,
  now = Date.now(),
) {
  if (generation === holdGeneration && readyForWrites(200, proof, now))
    released = generation;
}
export function validServicePhase(
  status: number,
  data: unknown,
  now = Date.now(),
  writesOnly = false,
) {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return (
    status === 200 &&
    d.version === 1 &&
    d.scope === (writesOnly ? "writes" : "all") &&
    d.state === (writesOnly ? "degraded" : "ready") &&
    typeof d.eventId === "string" &&
    !!d.eventId.trim() &&
    typeof d.updatedAt === "string" &&
    typeof d.expiresAt === "string" &&
    Date.parse(d.updatedAt) <= now + 2000 &&
    Date.parse(d.updatedAt) < Date.parse(d.expiresAt) &&
    Date.parse(d.expiresAt) > now
  );
}
export function readyForWrites(
  status: number,
  data: unknown,
  now = Date.now(),
) {
  return validServicePhase(status, data, now);
}
export function bindPlatformActor(id: string) {
  actorHeader = encodeURIComponent(id);
}

export const checkSessionEvent = "grease:check-session";
export const refreshListEvent = "grease:refresh-list";
export const operationEvent = "grease:operation";
const running = new Set<string>();
const key = (actor: string) => "grease:pending:" + actor;
export function pendingOperation(actor: string) {
  const id = sessionStorage.getItem(key(encodeURIComponent(actor)));
  return id && !running.has(id) && /^[a-f0-9-]{36}$/.test(id) ? id : null;
}
export function acknowledge(actor: string, id: string) {
  const storageKey = key(encodeURIComponent(actor));
  if (sessionStorage.getItem(storageKey) === id)
    sessionStorage.removeItem(storageKey);
  window.dispatchEvent(new Event(operationEvent));
  window.dispatchEvent(new Event(refreshListEvent));
}
const uncertain = () =>
  new AppProblem({
    code: "OPERATION_UNKNOWN",
    title: "尚未確認案件結果",
    userMessage: "請先查回原操作，勿重複送出。",
    retryable: false,
  });

/** All identities, results and snapshots are computed by the application server. */
export async function platformRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    passive?: boolean;
    previous?: { tag: string; value: T };
    onTag?: (tag: string) => void;
  } = {},
): Promise<T> {
  const headers = new Headers();
  headers.set("Accept", "application/json");
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  if (actorHeader) headers.set("X-Grease-Actor", actorHeader);
  if (options.previous?.tag) headers.set("If-None-Match", options.previous.tag);
  const writing = !!options.method && options.method !== "GET";
  if (!writing && options.passive) headers.set("X-Jenfu-Session-Probe", "1");
  if (writing && pendingHold())
    throw new AppProblem({
      code: "SERVICE_MAINTENANCE",
      title: "系統更新中",
      userMessage: "尚未送出，請等服務恢復後再操作。",
      retryable: false,
    });
  const tracked = writing && !path.startsWith("/api/cases/operations/");
  const storageKey = key(actorHeader);
  const id = tracked ? crypto.randomUUID() : null;
  if (id) {
    if (!actorHeader || sessionStorage.getItem(storageKey)) throw uncertain();
    sessionStorage.setItem(storageKey, id);
    running.add(id);
    path = "/api/cases/operations/" + id + path.slice(4);
  }
  try {
    const response = await fetch(path, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers,
      signal: AbortSignal.timeout(writing ? 60000 : 15000),
      redirect: "error",
      cache: "no-store",
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (
      id &&
      response.ok &&
      response.headers.get("X-Grease-Committed-Operation") !== id
    )
      throw uncertain();
    if (response.status === 304 && options.previous)
      return options.previous.value;
    if (response.status === 401 || response.status === 403)
      window.dispatchEvent(new Event(checkSessionEvent));
    const raw = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = undefined;
    }
    if (response.status === 503) {
      if (
        raw.trim() === "系統維護中，請稍後再試。" ||
        (payload as { code?: string } | undefined)?.code ===
          "SERVICE_MAINTENANCE"
      ) {
        holdWrites();
        window.dispatchEvent(new Event(checkSessionEvent));
      }
    }
    if (!payload || typeof payload !== "object" || response.status >= 500) {
      const maintenance =
        response.status === 503 &&
        (raw.trim() === "系統維護中，請稍後再試。" ||
          (payload as { code?: string } | undefined)?.code ===
            "SERVICE_MAINTENANCE");
      throw new AppProblem({
        code: maintenance ? "SERVICE_MAINTENANCE" : "SERVICE_UNAVAILABLE",
        title: maintenance ? "系統更新中" : "暫時無法確認案件狀態",
        userMessage: writing
          ? "尚未確認儲存結果，請先查回案件，勿重複送出。"
          : "請保留此頁面，待連線恢復後再查看。",
        retryable: !writing,
      });
    }
    if (
      id &&
      sessionStorage.getItem(storageKey) === id &&
      (response.ok ||
        (response.status >= 400 &&
          response.status < 500 &&
          typeof (payload as { code?: unknown }).code === "string"))
    )
      sessionStorage.removeItem(storageKey);
    if (!response.ok) {
      const details = payload as Partial<ProblemDetails> & {
        problem?: ProblemDetails;
      };
      throw new AppProblem(
        details.problem ?? {
          code: details.code ?? `HTTP_${response.status}`,
          title: details.title ?? "操作未完成",
          userMessage:
            details.userMessage ?? "案件操作未完成，請重新載入後再試。",
          retryable: response.status >= 500 || response.status === 409,
        },
      );
    }
    options.onTag?.(response.headers.get("ETag") ?? "");
    return payload as T;
  } catch (error) {
    if (error instanceof AppProblem) throw error;
    if (writing) throw uncertain();
    throw new AppProblem({
      code: "SERVICE_UNAVAILABLE",
      title: "連線中斷",
      userMessage: "請保留此頁面，恢復後再查詢。",
      retryable: true,
    });
  } finally {
    if (id) {
      running.delete(id);
      window.dispatchEvent(new Event(operationEvent));
    }
  }
}
