import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import pg from "pg";
const url = new URL(process.env.ADOPTION_TEST_DATABASE_URL ?? "");
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  !/^\/grease_adoption_[a-z0-9_]+$/.test(url.pathname)
)
  throw Error("Provide an empty disposable grease_adoption_* database.");
await build({
  entryPoints: ["server/local-adoption.ts"],
  outfile: "tmp/adoption-schema.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
const { schemaSnapshot, baselineSourceHashes } = await import(
  pathToFileURL(resolve("tmp/adoption-schema.mjs")).href
);
const client = new pg.Client({ connectionString: url.href });
await client.connect();
try {
  if (
    (await client.query("SELECT to_regnamespace('grease_trap_core') present"))
      .rows[0].present
  )
    throw Error(
      "Reference database must be empty; never reset an existing schema.",
    );
  await client.query(await readFile("db/local/foundation.sql", "utf8"));
  await client.query("SET ROLE jenfu_grease_trap_migrator");
  for (const path of [
    "db/migrations/001_cases.sql",
    "db/migrations/002_platform_sessions.sql",
  ])
    await client.query((await readFile(path, "utf8")).replaceAll("\r\n", "\n"));
  await client.query("RESET ROLE");
  const manifest = {
    contract: "grease.local-schema-baseline.v1",
    sources: await baselineSourceHashes(),
    schema: await schemaSnapshot(client),
  };
  await writeFile(
    "db/local/adoption-001-002.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      status: "GENERATED_FROM_DISPOSABLE_NATIVE_POSTGRESQL",
      sources: manifest.sources,
      tables: manifest.schema.tables.length,
    }),
  );
} finally {
  await client.end();
}
