import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => ({ accessToken: { findUnique } }) }));

const auth = await import("@/lib/auth");

const future = new Date(Date.now() + 86_400_000);
const activeToken = { id: "tok1", label: "Reviewer", role: "REVIEWER", maxRequests: 300, revokedAt: null, expiresAt: future };

beforeEach(() => findUnique.mockReset());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("tokens", () => {
  it("generates 256-bit, url-safe, unique tokens", () => {
    const a = auth.generateRawToken();
    const b = auth.generateRawToken();
    expect(a).toMatch(/^pr_[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("looks tokens up by SHA-256 hash only", async () => {
    findUnique.mockResolvedValue(activeToken);
    const raw = "pr_" + "x".repeat(43);
    await auth.authenticateToken(raw);
    expect(findUnique).toHaveBeenCalledWith({ where: { tokenHash: auth.sha256Hex(raw) } });
    expect(JSON.stringify(findUnique.mock.calls)).not.toContain(raw);
  });

  it("rejects malformed tokens without touching the database", async () => {
    for (const bad of ["", "short", "has spaces in it 1234567", "x".repeat(300)]) {
      expect(await auth.authenticateToken(bad)).toBeNull();
    }
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("rejects unknown, revoked and expired tokens", async () => {
    const raw = "pr_" + "y".repeat(43);
    findUnique.mockResolvedValueOnce(null);
    expect(await auth.authenticateToken(raw)).toBeNull();
    findUnique.mockResolvedValueOnce({ ...activeToken, revokedAt: new Date() });
    expect(await auth.authenticateToken(raw)).toBeNull();
    findUnique.mockResolvedValueOnce({ ...activeToken, expiresAt: new Date(Date.now() - 1000) });
    expect(await auth.authenticateToken(raw)).toBeNull();
  });

  it("returns only non-secret fields for an active token", async () => {
    findUnique.mockResolvedValue(activeToken);
    expect(await auth.authenticateToken("pr_" + "z".repeat(43))).toEqual({ id: "tok1", label: "Reviewer", role: "REVIEWER", maxRequests: 300 });
  });

  it("parses only well-formed Bearer headers", async () => {
    findUnique.mockResolvedValue(activeToken);
    expect(await auth.authenticateBearer(null)).toBeNull();
    expect(await auth.authenticateBearer("Basic abc")).toBeNull();
    expect(await auth.authenticateBearer("Bearer a b")).toBeNull();
    expect(await auth.authenticateBearer("Bearer pr_" + "z".repeat(43))).not.toBeNull();
  });
});

describe("sessions", () => {
  it("round-trips a valid session and re-checks the token in the database", async () => {
    findUnique.mockResolvedValue(activeToken);
    const cookie = auth.createSession("tok1")!;
    expect(await auth.verifySession(cookie)).toMatchObject({ id: "tok1" });
    expect(findUnique).toHaveBeenCalledWith({ where: { id: "tok1" } });
  });

  it("ends the session immediately when the token is revoked", async () => {
    const cookie = auth.createSession("tok1")!;
    findUnique.mockResolvedValue({ ...activeToken, revokedAt: new Date() });
    expect(await auth.verifySession(cookie)).toBeNull();
  });

  it("rejects a tampered payload (e.g. swapped token id)", async () => {
    findUnique.mockResolvedValue(activeToken);
    const [, sig] = auth.createSession("tok1")!.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "admin-token", exp: 9_999_999_999 })).toString("base64url");
    expect(await auth.verifySession(`${forged}.${sig}`)).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("rejects a tampered or missing signature", async () => {
    const [payload] = auth.createSession("tok1")!.split(".");
    expect(await auth.verifySession(`${payload}.AAAA`)).toBeNull();
    expect(await auth.verifySession(payload)).toBeNull();
    expect(await auth.verifySession(undefined)).toBeNull();
  });

  it("rejects expired sessions", async () => {
    findUnique.mockResolvedValue(activeToken);
    const cookie = auth.createSession("tok1")!;
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + (auth.SESSION_TTL_SECONDS + 60) * 1000);
    expect(await auth.verifySession(cookie)).toBeNull();
  });

  it("fails closed when the session secret is missing or weak", async () => {
    vi.stubEnv("SESSION_SECRET", "too-short");
    expect(auth.createSession("tok1")).toBeNull();
    expect(await auth.verifySession("a.b")).toBeNull();
  });

  it("a session signed with another secret is rejected", async () => {
    vi.stubEnv("SESSION_SECRET", "another-secret-another-secret-another-0000");
    const foreign = auth.createSession("tok1")!;
    vi.unstubAllEnvs();
    expect(await auth.verifySession(foreign)).toBeNull();
  });

  it("reads cookies by exact name", () => {
    const req = new Request("https://x.test", { headers: { cookie: `a=1; ${auth.SESSION_COOKIE}=abc.def; b=2` } });
    expect(auth.readCookie(req, auth.SESSION_COOKIE)).toBe("abc.def");
    expect(auth.readCookie(req, "missing")).toBeUndefined();
  });
});
