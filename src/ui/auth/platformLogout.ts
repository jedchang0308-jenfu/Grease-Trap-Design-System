// Only paired portal origins may receive this navigation. GET never ends a session.
export function hostedPortal(origin: string) {
  switch (origin) {
    case "https://grease-trap-stg-1055054506544.asia-east1.run.app":
      return "https://jenfu-platform-stg-1055054506544.asia-east1.run.app";
    case "https://grease-trap-prod-9536592944.asia-east1.run.app":
      return "https://jenfu-platform-prod-9536592944.asia-east1.run.app";
    default:
      return null;
  }
}

function pairedPortal() {
  const origin = window.location.origin;
  return origin === "http://127.0.0.1:1070"
    ? "http://localhost:1000"
    : hostedPortal(origin);
}

// A portal launch may start the native SSO exchange, never supply identity.
// Failures, bookmarks and account selection retain the native interactive path.
export function fromPlatformLaunch() {
  const portal = pairedPortal();
  if (!portal || !document.referrer || window.location.pathname === "/login")
    return false;
  const params = new URLSearchParams(window.location.search);
  if (
    ["reason", "auth_error", "error", "code", "state", "claim", "capture"].some(
      (k) => params.has(k),
    )
  )
    return false;
  try {
    if (new URL(document.referrer).origin !== portal) return false;
    const key = "jenfu.sso.lastAttempt";
    const now = Date.now();
    if (now - Number(sessionStorage.getItem(key)) < 30000) return false;
    sessionStorage.setItem(key, String(now));
    return true;
  } catch {
    return false;
  }
}

export function requestPlatformLogout() {
  const portal = pairedPortal();
  if (!portal) return false;
  window.location.assign(portal + "/?action=logout");
  return true;
}
