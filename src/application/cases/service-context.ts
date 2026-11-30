import { AppProblem } from "@/application/problem";
import type { CaseStore } from "@/infrastructure/data/case-store";

export interface CaseActor {
  id: string;
  displayName: string;
}

/** Supplied only by the trusted HTTP/session boundary on the platform backend. */
export interface CaseContext {
  actor: CaseActor;
  store: CaseStore;
}

export async function resolveCaseContext(
  context?: CaseContext,
): Promise<CaseContext> {
  if (context) return context;
  if (import.meta.env.VITE_APP_MODE === "platform") {
    throw new Error(
      "Platform mutations must use business commands, not a browser store",
    );
  }
  const [{ caseStore }, { firebaseAuth }] = await Promise.all([
    import("@/infrastructure/data"),
    import("@/infrastructure/firebase/client"),
  ]);
  const user = firebaseAuth.currentUser;
  if (!user) {
    throw new AppProblem({
      code: "AUTH_REQUIRED",
      title: "匿名連線尚未完成",
      userMessage: "請等待匿名連線完成後再操作。",
      retryable: true,
    });
  }
  return {
    store: caseStore,
    actor: { id: user.uid, displayName: `訪客 ${user.uid.slice(0, 8)}` },
  };
}
