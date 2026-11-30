import { readFile } from "node:fs/promises";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { routeCaseRequest } from "../../server/cases/http";
import type { CaseRecord } from "@/infrastructure/data/case-store";
import type { CaseHistoryList } from "@/application/cases/history-service";

const databaseUrl = process.env.CASE_TEST_DATABASE_URL;
const actor = { id: "employee-alice", displayName: "工程師 Alice" };
const createInput = {
  customer: "測試客戶",
  location: "隔離環境",
  title: "雙軌案件",
  purpose: "回歸",
  taskCode: "T01_DINERS_TO_FLOW",
  mode: "DUAL_COMPARISON",
};

describe.skipIf(!databaseUrl)(
  "PostgreSQL case commands (disposable database only)",
  () => {
    const pool = new Pool({ connectionString: databaseUrl, max: 12 });
    const runtimeRole = `grease_case_test_${crypto.randomUUID().replaceAll("-", "")}`;

    beforeAll(async () => {
      // The caller must provision an empty dedicated database. Never reset an existing schema.
      const existing = await pool.query(
        "SELECT to_regnamespace('grease_trap_core') AS schema",
      );
      if (existing.rows[0].schema)
        throw new Error(
          "CASE_TEST_DATABASE_URL must name an empty disposable database",
        );
      await pool.query("CREATE SCHEMA grease_trap_core");
      await pool.query(
        await readFile(
          new URL("../../db/migrations/001_cases.sql", import.meta.url),
          "utf8",
        ),
      );
      await pool.query(`CREATE ROLE ${runtimeRole} NOLOGIN;
        GRANT USAGE ON SCHEMA grease_trap_core TO ${runtimeRole};
        GRANT SELECT,INSERT,UPDATE,DELETE ON grease_trap_core.cases TO ${runtimeRole};
        GRANT SELECT,INSERT ON grease_trap_core.case_revisions TO ${runtimeRole};
        GRANT SELECT,INSERT,UPDATE ON grease_trap_core.case_number_counters TO ${runtimeRole}`);
    });
    afterAll(async () => {
      const ownedRole = await pool.query(
        "SELECT 1 FROM pg_roles WHERE rolname=$1",
        [runtimeRole],
      );
      if (ownedRole.rowCount)
        await pool.query(
          `DROP OWNED BY ${runtimeRole}; DROP ROLE ${runtimeRole}`,
        );
      await pool.end();
    });

    async function command<T>(
      method: string,
      pathname: string,
      body?: unknown,
      client?: PoolClient,
    ): Promise<T> {
      const connection = client ?? (await pool.connect());
      if (!client) await connection.query("BEGIN");
      try {
        await connection.query(`SET LOCAL ROLE ${runtimeRole}`);
        const result = await routeCaseRequest({
          client: connection,
          actor,
          method,
          pathname,
          body,
          searchParams: new URLSearchParams(),
          requirePermission: () => {},
        });
        if (!client) await connection.query("COMMIT");
        return result as T;
      } catch (error) {
        if (!client) await connection.query("ROLLBACK");
        throw error;
      } finally {
        if (!client) connection.release();
      }
    }

    function calculation(record: CaseRecord, people = "120") {
      return {
        caseId: record.case_group_id,
        revisionNo: record.revision_no,
        taskCode: record.task_code,
        mode: record.mode,
        idempotencyKey: crypto.randomUUID(),
        expectedCaseVersion: record.version,
        currentInputs: {
          kind: "DINERS",
          diningType: "CHINESE",
          people,
          greaseCleaningDays: "7",
          sedimentCleaningDays: "7",
        },
        legacyInputs: {
          kind: "DINERS",
          people,
          qLitersPerPersonMeal: "35",
          operationHours: "8",
          safetyFactor: "1.5",
        },
        prepared_by: "forged",
        calculations: [{ adopted: { Q: "forged" } }],
      };
    }

    it("runs dual calculation, report snapshot, atomic revision, historical regeneration and cascade delete", async () => {
      const created = await command<CaseRecord>(
        "POST",
        "/api/cases",
        createInput,
      );
      expect(created.case_no).toMatch(/^GTC-\d{6}-\d{2}$/);
      expect(created.created_by).toBe(actor.id);
      const url = `/api/cases/${created.case_group_id}`;
      await command("POST", `${url}/calculate`, calculation(created));
      const saved = await command<CaseRecord>("GET", url);
      expect(saved.version).toBe(2);
      expect(saved.prepared_by).toBe(actor.id);
      expect(saved.calculations).toHaveLength(2);
      expect(
        saved.calculations.every((run) => run.inputHash.length === 64),
      ).toBe(true);
      expect(
        saved.calculations.some((run) =>
          Object.values(run.adopted).includes("forged"),
        ),
      ).toBe(false);
      const preview = await command<{ formalHtml: string }>(
        "GET",
        `${url}/reports/preview`,
      );
      expect(preview.formalHtml).toContain(created.case_no);
      await command("POST", `${url}/reports/export`, {
        expectedVersion: saved.version,
      });
      const exported = await command<CaseRecord>("GET", url);
      expect(exported.report_draft?.createdBy).toBe(actor.id);
      await command("POST", `${url}/revisions`, {
        expectedVersion: exported.version,
      });
      const history = await command<CaseHistoryList>("GET", `${url}/history`);
      expect(history.current.revision_no).toBe(2);
      expect(history.current.case_no).toBe(created.case_no);
      expect(history.revisions).toHaveLength(1);
      expect(history.revisions[0]).toEqual(exported);
      expect(history.missingRevisionNos).toEqual([]);
      const historical = await command<{
        historical: boolean;
        formalHtml: string;
      }>("GET", `${url}/revisions/1/report`);
      expect(historical.historical).toBe(true);
      expect(historical.formalHtml).toContain(created.case_no);
      await expect(
        pool.query(
          "UPDATE grease_trap_core.case_revisions SET document=document WHERE case_group_id=$1",
          [created.case_group_id],
        ),
      ).rejects.toMatchObject({ code: "23514" });
      await expect(
        command("DELETE", url, { expectedVersion: saved.version }),
      ).rejects.toMatchObject({ details: { code: "STALE_CASE_VERSION" } });
      await command("DELETE", url, {
        expectedVersion: history.current.version,
      });
      await expect(command("GET", url)).rejects.toMatchObject({
        details: { code: "CASE_NOT_FOUND" },
      });
      expect(
        (
          await pool.query(
            "SELECT count(*) FROM grease_trap_core.case_revisions WHERE case_group_id=$1",
            [created.case_group_id],
          )
        ).rows[0].count,
      ).toBe("0");
    });

    it("allocates unique numbers for simultaneous creates and rejects one competing stale save", async () => {
      const cases = await Promise.all(
        Array.from({ length: 8 }, () =>
          command<CaseRecord>("POST", "/api/cases", createInput),
        ),
      );
      expect(new Set(cases.map((record) => record.case_no)).size).toBe(8);
      const record = cases[0];
      const url = `/api/cases/${record.case_group_id}`;
      const outcomes = await Promise.allSettled([
        command("POST", `${url}/calculate`, calculation(record, "120")),
        command("POST", `${url}/calculate`, calculation(record, "240")),
      ]);
      expect(
        outcomes.filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      const failure = outcomes.find(
        ({ status }) => status === "rejected",
      ) as PromiseRejectedResult;
      expect(failure.reason).toMatchObject({
        details: { code: "STALE_CASE_VERSION" },
      });
      const saved = await command<CaseRecord>("GET", url);
      expect(saved.version).toBe(2);
      expect(["120", "240"]).toContain(
        saved.input_payload.currentInputs?.people,
      );
    });

    it("rolls back an archive when its replacement update fails", async () => {
      const record = await command<CaseRecord>(
        "POST",
        "/api/cases",
        createInput,
      );
      const url = `/api/cases/${record.case_group_id}`;
      await command("POST", `${url}/calculate`, calculation(record));
      await command("POST", `${url}/reports/export`, { expectedVersion: 2 });
      const connection = await pool.connect();
      await connection.query("BEGIN");
      try {
        await connection.query(`CREATE FUNCTION pg_temp.reject_case_replacement() RETURNS trigger
          LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected replacement failure'; END $$`);
        await connection.query(`CREATE TRIGGER reject_case_replacement BEFORE UPDATE ON grease_trap_core.cases
          FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_case_replacement()`);
        await expect(
          command(
            "POST",
            `${url}/revisions`,
            { expectedVersion: 3 },
            connection,
          ),
        ).rejects.toThrow("injected replacement failure");
        await connection.query("ROLLBACK");
      } finally {
        connection.release();
      }
      const history = await command<CaseHistoryList>("GET", `${url}/history`);
      expect(history.current.revision_no).toBe(1);
      expect(history.current.version).toBe(3);
      expect(history.revisions).toEqual([]);
    });

    it("checks permissions before executing data queries and rejects injected identity fields", async () => {
      const query = vi.fn();
      const client = { query } as unknown as PoolClient;
      const deny = vi.fn(() => {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      });
      for (const [method, pathname, permission] of [
        ["GET", "/api/cases", "read"],
        ["POST", "/api/cases", "write"],
        ["DELETE", `/api/cases/${crypto.randomUUID()}`, "delete"],
        ["GET", `/api/cases/${crypto.randomUUID()}/history`, "read"],
        ["GET", `/api/cases/${crypto.randomUUID()}/revisions/1/report`, "read"],
        ["POST", `/api/cases/${crypto.randomUUID()}/calculate`, "write"],
        ["POST", `/api/cases/${crypto.randomUUID()}/reports/export`, "write"],
        ["POST", `/api/cases/${crypto.randomUUID()}/revisions`, "write"],
      ]) {
        await expect(
          routeCaseRequest({
            client,
            actor,
            method,
            pathname,
            searchParams: new URLSearchParams(),
            body: createInput,
            requirePermission: deny,
          }),
        ).rejects.toMatchObject({ status: 403 });
        expect(deny).toHaveBeenLastCalledWith(permission);
      }
      expect(query).not.toHaveBeenCalled();
      await expect(
        command("POST", "/api/cases", {
          ...createInput,
          created_by: "attacker",
        }),
      ).rejects.toMatchObject({ status: 400 });
      const id = crypto.randomUUID();
      await expect(
        command("POST", `/api/cases/${id}/calculate`, {
          caseId: crypto.randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 400 });
    });
  },
);
