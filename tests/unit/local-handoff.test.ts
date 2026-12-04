import { expect, it } from "vitest";
import { validateHandoff, type SsoConfig } from "../../server/auth/sso";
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
