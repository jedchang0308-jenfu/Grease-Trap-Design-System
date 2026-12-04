import type { Pool } from "pg";
import { safeReturn } from "./sso";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export async function localLoginPage(pool: Pool, destination: string | null) {
  const people = await pool.query<{ id: string; display_name: string }>(
    "SELECT id, display_name FROM grease_trap_core.local_people WHERE enabled ORDER BY case_access DESC,id",
  );
  const buttons = people.rows
    .map(
      (person) =>
        `<button name="person" value="${escape(person.id)}">${escape(person.display_name)}</button>`,
    )
    .join(" ");
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>本機測試登入</title><main><h1>選擇本機測試身分</h1><form method="post" action="/api/auth/local/login"><input type="hidden" name="returnTo" value="${escape(safeReturn(destination))}">${buttons}</form></main></html>`;
}
