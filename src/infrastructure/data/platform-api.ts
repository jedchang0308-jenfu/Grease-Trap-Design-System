import { AppProblem, type ProblemDetails } from "@/application/problem";

/** All identities, results and snapshots are computed by the application server. */
export async function platformRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers:
      options.body === undefined
        ? undefined
        : { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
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
  return payload as T;
}
