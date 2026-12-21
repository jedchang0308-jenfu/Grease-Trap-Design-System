import { connectDatabase } from "./db";
import { applyMigrations } from "./migrate";
import { createApp } from "./app";
import { inspectRelease } from "./inspect";
import { noticeJob } from "./notice-job";
function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error("Missing " + key);
  return value;
}
function origin(key: string) {
  const raw = required(key);
  const parsed = new URL(raw);
  if (
    raw !== parsed.origin ||
    (parsed.protocol !== "https:" &&
      !(
        parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsed.hostname)
      ))
  )
    throw new Error("Invalid " + key);
  return raw;
}
async function serve() {
  const cookieKey = required("GREASE_TRAP_COOKIE_KEY");
  if (Buffer.byteLength(cookieKey) < 32)
    throw new Error("Invalid cookie signing key");
  const connection = await connectDatabase("runtime");
  const config = {
    appOrigin: origin("APP_ORIGIN"),
    platformOrigin: origin("PLATFORM_ORIGIN"),
    identityIssuer: required("IDENTITY_ISSUER"),
    cookieKey,
  };
  const app = createApp(connection.pool, config, "dist-platform");
  app.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "0.0.0.0");
  process.on("SIGTERM", () =>
    app.close(() => {
      void connection.close();
    }),
  );
}
if (process.argv.length === 2) await serve();
else if (process.argv.length === 3 && process.argv[2] === "migrate")
  await applyMigrations();
else if (process.argv[2] === "notice") {
  try {
    console.log(JSON.stringify(await noticeJob(process.argv.slice(3))));
  } catch {
    console.error("GREASE_NOTICE_STOP_READ_BACK");
    process.exitCode = 1;
  }
} else if (process.argv.length === 3 && process.argv[2] === "inspect") {
  try {
    await inspectRelease();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error(
      JSON.stringify({
        status: "FAILED",
        code: /^GREASE_INSPECT_[A-Z_]+$/.test(message)
          ? message
          : "GREASE_INSPECT_FAILED",
      }),
    );
    process.exitCode = 1;
  }
} else throw new Error("Unknown operation");
