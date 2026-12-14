import { lazy, Suspense, type ReactNode } from "react";
import { PlatformAuthProvider } from "./platform-auth-provider";

const Provider =
  import.meta.env.VITE_APP_MODE === "platform"
    ? PlatformAuthProvider
    : lazy(() =>
        import("./firebase-auth-provider").then((module) => ({
          default: module.FirebaseAuthProvider,
        })),
      );

export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div role="status">建立連線中…</div>}>
      <Provider>{children}</Provider>
    </Suspense>
  );
}
