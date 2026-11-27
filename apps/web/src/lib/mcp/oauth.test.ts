import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  code: { findUnique: vi.fn(), delete: vi.fn() },
  token: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  user: { findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { mcpOAuthAuthCode: mocks.code, mcpOAuthAccessToken: mocks.token, user: mocks.user } }));
vi.mock("@/lib/api-keys", () => ({ ALL_API_SCOPES: ["mail:send"], DOMAIN_READ_SCOPE: "domain:read", MAIL_SEND_SCOPE: "mail:send", hashApiKey: (s: string) => createHash("sha256").update(s).digest("hex") }));
vi.mock("@/lib/tenant", () => ({ getDefaultMembership: vi.fn() }));
import { exchangeAuthorizationCode, rotateRefreshToken, verifyMcpOAuthAccessToken } from "./oauth";
const verifier = "v".repeat(43);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.findUnique.mockResolvedValue({ id: "test-user", role: "BUREAU" });
  mocks.code.findUnique.mockResolvedValue({ id: "test-code", clientId: "test-client", userId: "test-user", redirectUri: "https://example.com/cb", resource: null, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), expiresAt: new Date(Date.now() + 60000) });
});
describe("annual MCP authorization", () => {
  it("issues access and refresh tokens for 365 days after a valid PKCE exchange", async () => {
    const before = Date.now();
    const result = await exchangeAuthorizationCode({ clientId: "test-client", code: "test-code", redirectUri: "https://example.com/cb", codeVerifier: verifier });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("exchange failed");
    expect(result.expires_in).toBe(31536000);
    const { data } = mocks.token.create.mock.calls[0][0];
    for (const key of ["expiresAt", "refreshExpiresAt"]) {
      expect(data[key].getTime()).toBeGreaterThanOrEqual(before + 31536000000);
      expect(data[key].getTime()).toBeLessThanOrEqual(Date.now() + 31536000000);
    }
    expect(data.tokenHash).not.toBe(result.access_token);
  });
  it("does not issue tokens with invalid PKCE", async () => {
    expect(await exchangeAuthorizationCode({ clientId: "test-client", code: "test-code", redirectUri: "https://example.com/cb", codeVerifier: "wrong" })).toEqual({ ok: false, error: "invalid_grant" });
    expect(mocks.token.create).not.toHaveBeenCalled();
  });
  it("continues to refuse expired and deleted access tokens", async () => {
    mocks.token.findUnique.mockResolvedValueOnce({ userId: "test-user", expiresAt: new Date(Date.now() - 1000) }).mockResolvedValueOnce(null);
    expect(await verifyMcpOAuthAccessToken("frmo_" + "x".repeat(40))).toBeNull();
    expect(await verifyMcpOAuthAccessToken("frmo_" + "x".repeat(40))).toBeNull();
  });
  it("does not revive an expired refresh token", async () => {
    mocks.token.findUnique.mockResolvedValue({ id: "test-token", clientId: "test-client", refreshExpiresAt: new Date(Date.now() - 1000) });
    expect(await rotateRefreshToken({ clientId: "test-client", refreshToken: "frmr_test" })).toEqual({ ok: false, error: "invalid_grant" });
    expect(mocks.token.create).not.toHaveBeenCalled();
  });
});
