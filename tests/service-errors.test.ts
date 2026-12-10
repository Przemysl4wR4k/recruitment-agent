import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settleCall = vi.fn();
const runAgent = vi.fn();
vi.mock("@/lib/limits", () => ({
  admitCall: async () => ({ ok: true, eventId: "ev1" }),
  recordEvent: vi.fn(),
  settleCall: (...a: unknown[]) => settleCall(...a),
}));
vi.mock("@/lib/agent/core", async (orig) => ({
  ...(await orig<typeof import("@/lib/agent/core")>()),
  runAgent: (...a: unknown[]) => runAgent(...a),
}));
const { askAgent } = await import("@/lib/agent/service");

const token = { id: "t1", maxRequests: 300 } as Parameters<typeof askAgent>[0];
const req = { message: "hi", history: [] };

beforeEach(() => {
  settleCall.mockReset();
  runAgent.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("askAgent: cost of failed calls", () => {
  it("a timeout may have been billed: settled at an upper bound, never as free", async () => {
    runAgent.mockRejectedValueOnce(new Anthropic.APIConnectionTimeoutError());
    const out = await askAgent(token, "REST", req);
    expect(out.ok).toBe(false);
    const { usage } = settleCall.mock.calls[0][1];
    // At least one full-length answer, so a timeout can never look cheaper than a real call.
    expect(usage.costUsd).toBeGreaterThan(2048 * 20 / 1e6);
  });

  it("a provider rejection (HTTP error) was not billed: the reservation is released", async () => {
    runAgent.mockRejectedValueOnce(new Anthropic.APIError(529, { type: "overloaded_error" }, "Overloaded", new Headers()));
    await askAgent(token, "REST", req);
    expect(settleCall.mock.calls[0][1]).toMatchObject({ status: "ERROR", usage: undefined });
  });
});
