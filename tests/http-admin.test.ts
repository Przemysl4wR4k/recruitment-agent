import { beforeEach, describe, expect, it, vi } from "vitest";
import { isSameOrigin, readJsonBody } from "@/lib/http";

const authenticateRequest = vi.fn();
vi.mock("@/lib/auth", () => ({ authenticateRequest }));
const { requireAdmin } = await import("@/lib/admin");

const req = (headers: Record<string, string> = {}, body?: string) =>
  new Request("https://agent.test/api/x", { method: "POST", headers, body });

describe("isSameOrigin", () => {
  it("accepts the same host and rejects others", () => {
    expect(isSameOrigin(req({ origin: "https://agent.test" }))).toBe(true);
    expect(isSameOrigin(req({ origin: "https://evil.test" }))).toBe(false);
    expect(isSameOrigin(req({ origin: "https://agent.test.evil.test" }))).toBe(false);
    expect(isSameOrigin(req({ origin: "null" }))).toBe(false);
  });

  it("without Origin, trusts only Sec-Fetch-Site: same-origin", () => {
    expect(isSameOrigin(req())).toBe(false);
    expect(isSameOrigin(req({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isSameOrigin(req({ "sec-fetch-site": "same-origin" }))).toBe(true);
  });
});

describe("readJsonBody", () => {
  it("rejects bodies declared or actually larger than the cap with 413", async () => {
    const declared = await readJsonBody(req({ "content-length": "999999" }, "{}"), 100);
    expect(declared.ok).toBe(false);
    if (!declared.ok) expect(declared.response.status).toBe(413);
    const actual = await readJsonBody(req({}, JSON.stringify({ pad: "x".repeat(200) })), 100);
    expect(actual.ok).toBe(false);
    if (!actual.ok) expect(actual.response.status).toBe(413);
  });

  it("counts bytes, not characters (multi-byte input)", async () => {
    const r = await readJsonBody(req({}, JSON.stringify({ m: "ż".repeat(40) })), 60);
    expect(r.ok).toBe(false);
  });

  it("stops reading a chunked body without Content-Length as soon as it passes the cap", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024).fill(32)); // never ends on its own
      },
    });
    const r = await readJsonBody(
      new Request("https://agent.test/api/x", { method: "POST", body: endless, duplex: "half" } as RequestInit),
      10_000,
    );
    expect(!r.ok && r.response.status).toBe(413);
    expect(pulled).toBeLessThan(20); // ~10 chunks of 1 KB, not an unbounded buffer
  });

  it("returns 400 for invalid JSON and the data for valid JSON", async () => {
    const bad = await readJsonBody(req({}, "{nope"), 100);
    expect(!bad.ok && bad.response.status).toBe(400);
    expect(await readJsonBody(req({}, '{"a":1}'), 100)).toEqual({ ok: true, data: { a: 1 } });
  });
});

describe("requireAdmin", () => {
  beforeEach(() => authenticateRequest.mockReset());
  const admin = { id: "a", label: "Owner", role: "ADMIN", maxRequests: 1 };
  const reviewer = { ...admin, role: "REVIEWER" };

  it("401 without credentials, 403 for a reviewer, ok for an admin", async () => {
    authenticateRequest.mockResolvedValueOnce(null);
    expect((await requireAdmin(req(), { mutating: false })) as { ok: boolean }).toMatchObject({ ok: false });
    authenticateRequest.mockResolvedValueOnce(null);
    const anon = await requireAdmin(req(), { mutating: false });
    expect(!anon.ok && anon.response.status).toBe(401);
    authenticateRequest.mockResolvedValueOnce(reviewer);
    const rev = await requireAdmin(req(), { mutating: false });
    expect(!rev.ok && rev.response.status).toBe(403);
    authenticateRequest.mockResolvedValueOnce(admin);
    expect(await requireAdmin(req(), { mutating: false })).toEqual({ ok: true, admin });
  });

  it("blocks cross-origin state changes made with the session cookie (CSRF)", async () => {
    authenticateRequest.mockResolvedValue(admin);
    const r = await requireAdmin(req({ origin: "https://evil.test" }), { mutating: true });
    expect(!r.ok && r.response.status).toBe(403);
    expect(authenticateRequest).not.toHaveBeenCalled();
  });

  it("allows Bearer-authenticated calls from scripts (no ambient credentials, so no CSRF)", async () => {
    authenticateRequest.mockResolvedValue(admin);
    expect((await requireAdmin(req({ authorization: "Bearer x" }), { mutating: true })).ok).toBe(true);
  });
});
