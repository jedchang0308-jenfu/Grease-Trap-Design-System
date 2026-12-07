import { readFile } from "node:fs/promises";
import { describe, it, expect, vi, afterEach } from "vitest";
import type { PoolClient } from "pg";
import {
  schemaSnapshot,
  snapshotDifferences,
  baselineSourceHashes,
  adoptExistingBaseline,
} from "../../server/local-adoption";

afterEach(() => vi.unstubAllEnvs());
describe("source-bound local existing-schema adoption", () => {
  it("binds the sealed disposable baseline to exact executable SQL", async () => {
    const manifest = JSON.parse(
      await readFile("db/local/adoption-001-002.json", "utf8"),
    );
    expect(manifest.sources).toEqual(await baselineSourceHashes());
    expect(manifest.schema.tables).toHaveLength(4);
  });
  it("rejects column, ownership, privilege, function and index drift", async () => {
    const schema = JSON.parse(
      await readFile("db/local/adoption-001-002.json", "utf8"),
    ).schema as Awaited<ReturnType<typeof schemaSnapshot>>;
    expect(snapshotDifferences(schema, structuredClone(schema))).toEqual([]);
    for (const key of [
      "columns",
      "tables",
      "tablePrivileges",
      "functions",
      "indexes",
    ] as const) {
      const actual = structuredClone(schema);
      actual[key].pop();
      expect(snapshotDifferences(schema, actual)).toEqual([key]);
    }
  });
  it("fails before querying whenever the caller is not a local runtime", async () => {
    vi.stubEnv("GREASE_TRAP_ENVIRONMENT", "prod");
    const query = vi.fn();
    await expect(
      adoptExistingBaseline({ query } as unknown as PoolClient),
    ).rejects.toThrow("local only");
    expect(query).not.toHaveBeenCalled();
  });
});
