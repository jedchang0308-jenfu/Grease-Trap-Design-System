import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

export const clientId = "grease-trap";
export const callbackPath = "/api/auth/jenfu-sso/callback";
export const transactionCookie = "__Host-jenfu_sso_tx";
export const sessionCookie = "__Host-grease_trap_session";
const stateShape = /^[A-Za-z0-9_-]{43}$/;
const textId = z.string().min(1).max(255);
const date = z.iso.datetime({ offset: true });
const assertion = z
  .object({
    contractVersion: z.literal("jenfu.sso-handoff.v5"),
    audience: z.literal(clientId),
    issuer: z.string(),
    identity: z.strictObject({
      identityIssuer: z.url(),
      identitySubject: textId,
      principalId: textId,
      employeeId: textId,
    }),
    authentication: z.strictObject({
      authenticatedAt: date,
      emailVerified: z.literal(true),
      email: z.email().max(320),
      signInProvider: z.string().min(1).max(128),
      secondFactor: z.literal("totp").nullable(),
      assuranceLevel: z.enum(["aal1", "aal2"]),
    }),
    authState: z.strictObject({
      authEpoch: z.number().int().nonnegative(),
      revokedBefore: date.nullable(),
    }),
    authorization: z.strictObject({
      applicationId: z.literal(clientId),
      assignmentVersion: z.number().int().positive(),
    }),
    issuedAt: date,
    expiresAt: date,
    sourceSessionExpiresAt: date,
  })
  .strict();
const localAssertion = z.strictObject({
  contractVersion: z.literal("jenfu.local-host-handoff.v1"),
  issuer: z.string(),
  audience: z.literal(clientId),
  source: z.literal("central-test"),
  identity: assertion.shape.identity,
  mappingRevision: z.string().regex(/^[1-9][0-9]*$/),
  authState: assertion.shape.authState,
  authenticatedAt: date,
  issuedAt: date,
  expiresAt: date,
  sourceSessionExpiresAt: date,
  authorization: assertion.shape.authorization,
});
const localAssertionV2 = localAssertion.extend({
  contractVersion: z.literal("jenfu.local-host-handoff.v2"),
  sourceSessionExpiresAt: z.null(),
  sessionPolicy: z.strictObject({
    policyVersion: z.literal("jenfu.local-session-policy.v1"),
    persistence: z.literal("local-unbounded"),
  }),
});
const localGoogleAssertion = z.strictObject({
  contractVersion: z.literal("jenfu.local-google-handoff.v1"),
  issuer: z.string(),
  audience: z.literal(clientId),
  source: z.literal("google"),
  identity: assertion.shape.identity,
  mappingRevision: z.string().regex(/^[1-9][0-9]*$/),
  authState: assertion.shape.authState,
  authenticatedAt: date,
  issuedAt: date,
  expiresAt: date,
  sourceSessionExpiresAt: z.null(),
  sessionPolicy: z.strictObject({
    policyVersion: z.literal("jenfu.local-session-policy.v1"),
    persistence: z.literal("local-unbounded"),
  }),
  googleProof: z.strictObject({
    email: z.email().max(320),
    emailVerified: z.literal(true),
    signInProvider: z.literal("google.com"),
    secondFactor: z.literal("totp").nullable(),
  }),
  authorization: assertion.shape.authorization,
});
export type Handoff =
  | z.infer<typeof assertion>
  | z.infer<typeof localAssertion>
  | z.infer<typeof localAssertionV2>
  | z.infer<typeof localGoogleAssertion>;
export interface SsoConfig {
  appOrigin: string;
  platformOrigin: string;
  identityIssuer: string;
  cookieKey: string;
  local?: {
    mode: "standalone" | "integrated";
    serviceToken?: string;
    testIdentityIssuer?: string;
  };
}
export function cookieNames(config: SsoConfig) {
  if (!config.local)
    return { session: sessionCookie, transaction: transactionCookie };
  const scope =
    "grease_" + config.local.mode + "_" + new URL(config.appOrigin).port;
  return {
    session: "__Host-" + scope + "_session",
    transaction: "__Host-" + scope + "_tx",
  };
}
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export const opaque = () => randomBytes(32).toString("base64url");
export function cookie(name: string, value: string, seconds: number) {
  return `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax; Secure`;
}
export function readCookie(header: string | undefined, name: string) {
  const values = (header ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item.startsWith(name + "="));
  return values.length === 1 ? values[0].slice(name.length + 1) : "";
}
export function safeReturn(path: string | null) {
  return path &&
    path.length <= 250 &&
    /^\/(?:rules|cases(?:\/new|\/[\da-f-]{36}(?:\/report|\/history(?:\/[1-9]\d{0,3}(?:\/report)?)?)?)?)?$/i.test(
      path,
    )
    ? path
    : "/";
}
function mac(config: SsoConfig, payload: string) {
  return createHmac("sha256", config.cookieKey)
    .update("jenfu-sso-transaction-v1\0")
    .update(payload)
    .digest("base64url");
}
export function beginLogin(
  config: SsoConfig,
  returnTo: string | null,
  now = Date.now(),
) {
  const state = opaque();
  const verifier = opaque();
  const issuer = config.platformOrigin + "/api/sso";
  const payload = Buffer.from(
    JSON.stringify({
      state,
      verifier,
      returnTo: returnTo === "/" ? "/cases" : safeReturn(returnTo),
      issued: now,
      issuer,
      clientId,
    }),
  ).toString("base64url");
  const target = new URL(issuer + "/authorize");
  target.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: config.appOrigin + callbackPath,
    state,
    code_challenge: digest(verifier),
    code_challenge_method: "S256",
  }).toString();
  return {
    target: target.href,
    cookie: cookie(
      cookieNames(config).transaction,
      payload + "." + mac(config, payload),
      300,
    ),
  };
}
export function matchCallback(
  config: SsoConfig,
  raw: string,
  query: URLSearchParams,
  now = Date.now(),
) {
  const parts = raw.split(".");
  if (parts.length !== 2 || raw.length > 3000 || !stateShape.test(parts[1]))
    return null;
  if (
    !timingSafeEqual(Buffer.from(mac(config, parts[0])), Buffer.from(parts[1]))
  )
    return null;
  const tx = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as {
    state: string;
    verifier: string;
    returnTo: string;
    issued: number;
    issuer: string;
    clientId: string;
  };
  if (
    tx.clientId !== clientId ||
    tx.issuer !== config.platformOrigin + "/api/sso" ||
    query.getAll("iss").length !== 1 ||
    query.get("iss") !== tx.issuer ||
    query.getAll("state").length !== 1 ||
    query.get("state") !== tx.state ||
    now < tx.issued ||
    now - tx.issued >= 300000
  )
    return null;
  return tx;
}
export function validateHandoff(
  config: SsoConfig,
  input: unknown,
  now = Date.now(),
) {
  const local =
    typeof input === "object" &&
    input !== null &&
    "contractVersion" in input &&
    (input.contractVersion === "jenfu.local-host-handoff.v1" ||
      input.contractVersion === "jenfu.local-host-handoff.v2" ||
      input.contractVersion === "jenfu.local-google-handoff.v1");
  const localGoogle =
    local &&
    (input as { contractVersion: string }).contractVersion ===
      "jenfu.local-google-handoff.v1";
  if (
    local &&
    (config.local?.mode !== "integrated" ||
      (!localGoogle && !config.local.testIdentityIssuer) ||
      (localGoogle && !config.identityIssuer))
  )
    throw new Error("Local handoff disabled");
  const persistentPolicy =
    local &&
    (input as { contractVersion: string }).contractVersion !==
      "jenfu.local-host-handoff.v1";
  const result = localGoogle
    ? localGoogleAssertion.parse(input)
    : persistentPolicy
      ? localAssertionV2.parse(input)
      : local
        ? localAssertion.parse(input)
        : assertion.parse(input);
  const authenticated = Date.parse(
    "authenticatedAt" in result
      ? result.authenticatedAt
      : result.authentication.authenticatedAt,
  );
  const issued = Date.parse(result.issuedAt);
  const expiry = Date.parse(result.expiresAt);
  if (
    result.issuer !== config.platformOrigin + "/api/sso" ||
    result.identity.identityIssuer !==
      (localGoogle
        ? config.identityIssuer
        : local
          ? config.local?.testIdentityIssuer
          : config.identityIssuer) ||
    issued > now + 60000 ||
    authenticated > Math.min(issued, now) + 60000 ||
    expiry <= now ||
    expiry <= issued ||
    expiry > issued + 60000 ||
    (!persistentPolicy &&
      expiry > Date.parse(result.sourceSessionExpiresAt!)) ||
    (result.authState.revokedBefore &&
      authenticated <= Date.parse(result.authState.revokedBefore))
  ) {
    throw new Error("SSO assertion rejected");
  }
  return result;
}
async function cloudServiceToken(config: SsoConfig) {
  const metadata = new URL(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity",
  );
  metadata.searchParams.set("audience", config.platformOrigin);
  metadata.searchParams.set("format", "full");
  const token = await fetch(metadata, {
    headers: { "Metadata-Flavor": "Google" },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!token.ok || token.headers.get("Metadata-Flavor") !== "Google")
    throw new Error("Service identity unavailable");
  return token.text();
}
export async function exchangeCode(
  config: SsoConfig,
  code: string,
  verifier: string,
) {
  if (!stateShape.test(code)) throw new Error("Invalid code");
  const serviceToken = config.local
    ? config.local.serviceToken
    : await cloudServiceToken(config);
  if (!serviceToken || config.local?.mode === "standalone")
    throw new Error("Service identity unavailable");
  const response = await fetch(config.platformOrigin + "/api/sso/token", {
    method: "POST",
    headers: { "X-Jenfu-Service-Identity": "Bearer " + serviceToken },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      redirect_uri: config.appOrigin + callbackPath,
      code_verifier: verifier,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Platform exchange rejected");
  return validateHandoff(config, await response.json());
}
