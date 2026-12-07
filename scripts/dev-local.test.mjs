import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { invocation, runInvocation } from "./dev-local.mjs";

test("no argument preserves the legacy launcher", () => {
  const plan = invocation([]);
  assert.match(plan.command, /powershell/);
  assert.ok(plan.args.includes("scripts/start-firebase-emulators.ps1"));
});
test("solo/joint use the existing local host and exact integrated flag", () => {
  const solo = invocation(["solo"]),
    joint = invocation(["joint"]);
  assert.equal(solo.command, process.execPath);
  assert.deepEqual(joint.args, [...solo.args, "--integrated"]);
  assert.ok(solo.args.includes("scripts/local-host.mjs"));
  assert.ok(solo.args.includes("--env-file-if-exists=.grease-local.env"));
});
test("unknown modes and trailing input are rejected before spawn", () => {
  for (const args of [
    ["other"],
    ["--integrated"],
    ["solo", "joint"],
    ["joint", "--bad"],
  ]) {
    assert.throws(() => invocation(args), /Use npm run dev:local/);
  }
});
test("child exit status is retained", async () => {
  assert.equal(
    await runInvocation(
      { command: process.execPath, args: ["-e", "process.exit(7)"] },
      new EventEmitter(),
    ),
    7,
  );
});
test("IPC shutdown reaches child and completes cleanup before returning", async () => {
  const parent = new EventEmitter();
  const result = runInvocation(
    {
      command: process.execPath,
      args: [
        "-e",
        "const timer=setTimeout(()=>process.exit(99),3000);process.on('message',m=>{if(m==='shutdown'){clearTimeout(timer);setTimeout(()=>process.exit(0),30)}});",
      ],
    },
    parent,
  );
  // Queue on the child IPC channel; Node delivers it once the fixture installs its listener.
  parent.emit("message", "shutdown");
  assert.equal(await result, 0);
  assert.equal(parent.listenerCount("message"), 0);
});
