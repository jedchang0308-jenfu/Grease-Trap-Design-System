import { afterEach, expect, it, vi } from "vitest";
import { connectDatabase } from "../../server/db";

// Exercise the cloud configuration without contacting IAM or a database.
const connector = vi.hoisted(() => ({
  getOptions: vi.fn(async () => ({})),
  close: vi.fn(),
}));
vi.mock("@google-cloud/cloud-sql-connector", () => ({
  Connector: class {
    getOptions = connector.getOptions;
    close = connector.close;
  },
  AuthTypes: { IAM: "IAM" },
  IpAddressTypes: { PRIVATE: "PRIVATE" },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([
  ["runtime", 2],
  ["migrator", 1],
] as const)(
  "limits the %s pool and closes its connector",
  async (purpose, limit) => {
    vi.stubEnv("GREASE_TRAP_ENVIRONMENT", "prod");
    const db = await connectDatabase(purpose);
    try {
      expect(connector.getOptions).toHaveBeenCalledTimes(1);
      expect(db.pool.options.max).toBe(limit);
      expect(db.pool.totalCount).toBe(0);
    } finally {
      await db.close();
    }
    expect(connector.close).toHaveBeenCalledTimes(1);
  },
);
