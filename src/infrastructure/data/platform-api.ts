import { AppProblem, type ProblemDetails } from "@/application/problem";

let actorHeader = "";
export function bindPlatformActor(id: string) {
  actorHeader = encodeURIComponent(id);
}

export const checkSessionEvent = "grease:check-session";
export const refreshListEvent = "grease:refresh-list";

/** All identities, results and snapshots are computed by the application server. */
export async function platformRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    previous?: { tag: string; value: T };
    onTag?: (tag: string) => void;
  } = {},
): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  if (actorHeader) headers.set("X-Grease-Actor", actorHeader);
  if (options.previous?.tag) headers.set("If-None-Match", options.previous.tag);
  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers,
    signal: options.method ? undefined : AbortSignal.timeout(15000),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (response.status === 304 && options.previous)
    return options.previous.value;
  if (response.status === 401 || response.status === 403)
    window.dispatchEvent(new Event(checkSessionEvent));
  const payload: unknown = await response.json();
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
}
