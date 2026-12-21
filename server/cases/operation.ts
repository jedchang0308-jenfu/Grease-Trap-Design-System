import { routeCaseRequest, type CaseRequest } from "./http";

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
  // Closing a still unobserved command fences any late arrival. If it is in
  // flight the close waits for commit/rollback and returns the actual outcome.
  if (!lookup)
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [id],
    );
  const receipt = (
    await client.query(
      `SELECT outcome,case_group_id AS "caseId"
 FROM grease_trap_core.case_operations WHERE operation_id=$1 AND principal_id=$2
 AND identity_source=$3 AND identity_issuer=$4`,
      identity,
    )
  ).rows[0];
  if (lookup) return receipt ?? { outcome: "unknown" };
  if (close && receipt) return receipt;
  const conflict = () =>
    Object.assign(new Error("操作識別碼已使用，請查回案件。"), { status: 409 });
  if (receipt) throw conflict();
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
 (operation_id,principal_id,identity_source,identity_issuer,outcome,case_group_id)
 VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [...identity, outcome, caseId],
  );
  if (!inserted.rowCount) throw conflict();
  return result;
}
