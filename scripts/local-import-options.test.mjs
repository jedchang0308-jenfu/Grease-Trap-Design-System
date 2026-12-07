import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { importOptions } from "./local-import-options.mjs";
const source = resolve("private-source.json"),
  hash = "a".repeat(64);
test("legacy import is a dry run unless apply and the reviewed SHA are explicit", () => {
  assert.deepEqual(importOptions(["--source", source]), {
    apply: false,
    source,
  });
  assert.deepEqual(
    importOptions(["--source", source, "--expected-sha256", hash, "--apply"]),
    { apply: true, source, expectedSourceSha256: hash },
  );
  assert.throws(
    () => importOptions(["--source", source, "--apply"]),
    /requires the reviewed/,
  );
});
test("malformed source bindings never reach the database", () => {
  for (const args of [
    [],
    ["--source", "relative.json"],
    ["--source", source, "--source", source],
    ["--source", source, "--expected-sha256", "wrong"],
    ["--source", source, "--apply", "--apply"],
    ["--source", source, "--force"],
  ])
    assert.throws(() => importOptions(args));
});
