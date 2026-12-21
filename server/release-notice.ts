// Owner job only. The caller supplies the verified release identity separately
// from the public event. No URL, database credentials or SQL from a browser.
export async function changeReleaseNotice(
  client: Pick<import("pg").Pool, "query">,
  releaseId: string,
  change: {
    action: "schedule" | "cancel" | "extend";
    revision: number;
    eventId: string;
    startsAt?: string;
    expiresAt?: string;
    scope?: "all" | "writes";
  },
) {
  const {
    action,
    revision,
    eventId,
    startsAt,
    expiresAt,
    scope = "all",
  } = change;
  if (
    typeof releaseId !== "string" ||
    !/^[A-Za-z0-9._:-]{1,160}$/.test(releaseId) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !["schedule", "extend", "cancel"].includes(action) ||
    !["all", "writes"].includes(scope) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(eventId) ||
    (action !== "cancel" &&
      !(Date.parse(startsAt ?? "") < Date.parse(expiresAt ?? "")))
  )
    throw Error("NOTICE_INVALID");
  const cancel = action === "cancel";
  const result = await client.query(
    `
    UPDATE grease_trap_core.release_notice
       SET revision=revision+1, release_id=CASE WHEN $1='cancel' THEN NULL ELSE $2 END,
           event_id=CASE WHEN $1='cancel' THEN NULL ELSE $3::uuid END,
           scope=$4, starts_at=$5, expires_at=$6, updated_at=statement_timestamp()
     WHERE singleton AND revision=$7 AND (
       ($1='schedule' AND (release_id IS NULL OR expires_at <= statement_timestamp()))
       OR ($1 IN ('extend','cancel') AND release_id=$2 AND event_id=$3::uuid
         AND ($1='cancel' OR (expires_at > statement_timestamp() AND $5 > starts_at))))
    RETURNING revision,event_id,starts_at,expires_at,scope`,
    [
      action,
      releaseId,
      eventId,
      scope,
      cancel ? null : startsAt,
      cancel ? null : expiresAt,
      revision,
    ],
  );
  if (result.rowCount !== 1) throw Error("NOTICE_CONFLICT_READ_BACK");
  return result.rows[0];
}
