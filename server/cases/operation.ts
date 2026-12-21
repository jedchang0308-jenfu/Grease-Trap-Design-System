import { routeCaseRequest, type CaseRequest } from "./http";
import { createHash } from "node:crypto";

// Only the new route accepts tracked commands. An older revision cannot
// accidentally commit a command without its receipt by ignoring a new header.
export async function routeCaseOperation(
  request: CaseRequest,
  source: string,
  issuer: string,
) {
  const { method, pathname, client, actor } = request;
  const match =
    /^\/api\/cases\/operations\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(\/cases(?:\/.*)?|\/close)?$/.exec(
      pathname,
    );
  if (!match) return routeCaseRequest(request);
  const [, id, target] = match;
  const close = target === "/close" && method === "POST";
  const lookup = !target && method === "GET";
  if (
    !lookup &&
    !close &&
    (!target?.startsWith("/cases") || !["POST", "DELETE"].includes(method))
  )
    throw Object.assign(new Error("案件操作格式錯誤"), { status: 400 });
  await request.requirePermission(
    lookup ? "read" : method === "DELETE" ? "delete" : "write",
  );
  const identity = [id, actor.id, source, issuer];
  const digest = createHash("sha256")
    .update(JSON.stringify([method, target, request.body]))
    .digest("hex");
  // Closing a still unobserved command fences any late arrival. If it is in
  // flight the close waits for commit/rollback and returns the actual outcome.
  if (!lookup)
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [id],
    );
  const receipt = (
    await client.query(
      `SELECT outcome,case_group_id AS "caseId",command_digest
 FROM grease_trap_core.case_operations WHERE operation_id=$1 AND principal_id=$2
 AND identity_source=$3 AND identity_issuer=$4`,
      identity,
    )
  ).rows[0];
  if (lookup || (close && receipt))
    return receipt
      ? { outcome: receipt.outcome, caseId: receipt.caseId }
      : { outcome: "unknown" };
  const conflict = () =>
    Object.assign(new Error("操作識別碼已使用，請查回案件。"), { status: 409 });
  if (receipt) {
    if (receipt.command_digest && receipt.command_digest !== digest)
      throw Object.assign(new Error("操作識別碼與原操作內容不符。"), {
        status: 409,
      });
    throw conflict();
  }
  const result = close
    ? { outcome: "closed" }
    : await routeCaseRequest({ ...request, pathname: "/api" + target });
  const caseId = close
    ? null
    : target.split("/")[2] ||
      (result as { case_group_id: string }).case_group_id;
  const outcome = close
    ? "closed"
    : method === "DELETE"
      ? "deleted"
      : "committed";
  const inserted = await client.query(
    `INSERT INTO grease_trap_core.case_operations
 (operation_id,principal_id,identity_source,identity_issuer,outcome,case_group_id,command_digest,command_kind)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    [
      ...identity,
      outcome,
      caseId,
      digest,
      close
        ? "close"
        : method === "DELETE"
          ? "delete"
          : target.replace(/\/$/, "").split("/").at(-1) === "cases"
            ? "create"
            : target.replace(/\/$/, "").split("/").at(-1),
    ],
  );
  if (!inserted.rowCount) throw conflict();
  return result;
}
