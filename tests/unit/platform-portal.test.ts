import { afterEach, expect, it, vi } from "vitest";
import {
  fromPlatformLaunch,
  requestPlatformLogout,
  hostedPortal,
} from "../../src/ui/auth/platformLogout";

afterEach(() => vi.unstubAllGlobals());
const stg = "stg-1055054506544.asia-east1.run.app";
const prod = "prod-9536592944.asia-east1.run.app";
it.each([
  [stg, prod],
  [prod, stg],
])("pairs launch and global logout only within %s", (host, other) => {
  const origin = "https://grease-trap-" + host;
  const portal = "https://jenfu-platform-" + host;
  const assign = vi.fn();
  vi.stubGlobal("window", {
    location: { origin, assign, pathname: "/", search: "" },
  });
  vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal("document", {
    referrer: "https://jenfu-platform-" + other + "/",
  });
  expect(fromPlatformLaunch()).toBe(false);
  vi.stubGlobal("document", { referrer: portal + "/" });
  expect(fromPlatformLaunch()).toBe(true);
  expect(requestPlatformLogout()).toBe(true);
  expect(assign).toHaveBeenCalledWith(portal + "/?action=logout");
  expect(hostedPortal(origin + ".example.org")).toBeNull();
  expect(hostedPortal("http://127.0.0.1:1070")).toBeNull();
});
