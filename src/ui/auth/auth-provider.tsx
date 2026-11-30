import { lazy, Suspense, type ReactNode } from "react";

const Provider =
  import.meta.env.VITE_APP_MODE === "platform"
    ? lazy(() =>
        import("./platform-auth-provider").then((module) => ({
          default: module.PlatformAuthProvider,
        })),
      )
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
