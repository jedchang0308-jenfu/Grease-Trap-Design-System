import { expect, it } from "vitest";
import {
  beginLogin,
  matchCallback,
  validateHandoff,
  type SsoConfig,
} from "../../server/auth/sso";
const now = Date.now();
const config: SsoConfig = {
  appOrigin: "http://127.0.0.1:1070",
  platformOrigin: "http://localhost:1000",
  identityIssuer: "https://google.invalid",
  cookieKey: "test",
  local: {
    mode: "integrated",
    testIdentityIssuer: "urn:jenfu:local-principal-sandbox",
  },
};
const proof = {
  contractVersion: "jenfu.local-host-handoff.v1",
  issuer: config.platformOrigin + "/api/sso",
  audience: "grease-trap",
  source: "central-test",
  identity: {
    identityIssuer: config.local!.testIdentityIssuer,
    identitySubject: "separate-test-subject",
    principalId: "central-person",
    employeeId: "employee",
  },
  mappingRevision: "1",
  authState: { authEpoch: 1, revokedBefore: null },
  authenticatedAt: new Date(now - 1000).toISOString(),
  issuedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 60000).toISOString(),
  sourceSessionExpiresAt: new Date(now + 3600000).toISOString(),
  authorization: { applicationId: "grease-trap", assignmentVersion: 2 },
};
it("accepts the exact local central proof only on the explicitly bound integrated server", () => {
  expect(validateHandoff(config, proof, now).identity.principalId).toBe(
    "central-person",
  );
  for (const bad of [
    { ...proof, source: "google" },
    { ...proof, audience: "fms" },
    { ...proof, authorization: null },
    { ...proof, expiresAt: new Date(now + 60001).toISOString() },
    {
      ...proof,
      identity: { ...proof.identity, identityIssuer: config.identityIssuer },
    },
  ])
    expect(() => validateHandoff(config, bad, now)).toThrow();
  expect(() =>
    validateHandoff({ ...config, local: undefined }, proof, now),
  ).toThrow();
  expect(() =>
    validateHandoff(
      {
        ...config,
        local: {
          mode: "standalone",
          testIdentityIssuer: config.local!.testIdentityIssuer,
        },
      },
      proof,
      now,
    ),
  ).toThrow();
});

it("requires an exact v2 policy object and null source expiry for persistent central sessions", () => {
  const persistentProof = {
    ...proof,
    contractVersion: "jenfu.local-host-handoff.v2",
    sourceSessionExpiresAt: null,
    sessionPolicy: {
      policyVersion: "jenfu.local-session-policy.v1",
      persistence: "local-unbounded",
    },
  };
  expect(validateHandoff(config, persistentProof, now).contractVersion).toBe(
    "jenfu.local-host-handoff.v2",
  );
  for (const bad of [
    {
      ...persistentProof,
      sourceSessionExpiresAt: proof.sourceSessionExpiresAt,
    },
    {
      ...persistentProof,
      sessionPolicy: {
        ...persistentProof.sessionPolicy,
        persistence: "finite",
      },
    },
    {
      ...proof,
      sessionPolicy: persistentProof.sessionPolicy,
    },
  ])
    expect(() => validateHandoff(config, bad, now)).toThrow();
});

it("accepts only the exact local Google proof and preserves the established second factor", () => {
  const googleBase = {
    contractVersion: "jenfu.local-google-handoff.v1",
    issuer: config.platformOrigin + "/api/sso",
    audience: "grease-trap",
    source: "google",
    identity: {
      ...proof.identity,
      identityIssuer: config.identityIssuer,
    },
    mappingRevision: "1",
    authState: proof.authState,
    authenticatedAt: new Date(now - 1000).toISOString(),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 59000).toISOString(),
    sourceSessionExpiresAt: null,
    sessionPolicy: {
      policyVersion: "jenfu.local-session-policy.v1",
      persistence: "local-unbounded",
    },
    authorization: proof.authorization,
  };
  for (const secondFactor of [null, "totp"] as const) {
    const accepted = validateHandoff(config, {
      ...googleBase,
      googleProof: {
        email: "verified@example.invalid",
        emailVerified: true,
        signInProvider: "google.com",
        secondFactor,
      },
    });
    expect(accepted.contractVersion).toBe("jenfu.local-google-handoff.v1");
    if ("googleProof" in accepted)
      expect(accepted.googleProof.secondFactor).toBe(secondFactor);
  }
  for (const bad of [
    {
      emailVerified: false,
      email: "verified@example.invalid",
      signInProvider: "google.com",
      secondFactor: null,
    },
    {
      emailVerified: true,
      email: "verified@example.invalid",
      signInProvider: "password",
      secondFactor: null,
    },
    {
      emailVerified: true,
      email: "verified@example.invalid",
      signInProvider: "google.com",
      secondFactor: "sms",
    },
  ])
    expect(() =>
      validateHandoff(config, { ...googleBase, googleProof: bad }),
    ).toThrow();
});

it.each([
  ["/", "/cases"],
  ["/rules", "/rules"],
  ["//outside.invalid", "/"],
])("preserves a safe destination for %s", (path, expected) => {
  const start = beginLogin(config, path, now);
  const raw = start.cookie.split(";")[0].split("=")[1];
  const query = new URLSearchParams({
    state: new URL(start.target).searchParams.get("state")!,
    iss: config.platformOrigin + "/api/sso",
  });
  expect(matchCallback(config, raw, query, now)?.returnTo).toBe(expected);
});
