import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake Anthropic client: the test decides which text deltas the "model" streams.
const script: { deltas: string[]; stop: string; failAfter?: number; snapshotOutput?: number } = { deltas: [], stop: "end_turn" };
const usage = { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 7000, cache_creation_input_tokens: 0 };
const message = () => ({ model: "claude-opus-5-5", stop_reason: script.stop, usage, content: [{ type: "text", text: script.deltas.join("") }] });
const abort = vi.fn();
const create = vi.fn(async (params: { messages: { role: string }[] }) => (void params, message()));

vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    beta = {
      messages: {
        create,
        stream: () => ({
          abort,
          // Like the SDK: the snapshot's output_tokens may lag behind the streamed text.
          currentMessage: { ...message(), usage: { ...usage, output_tokens: script.snapshotOutput ?? usage.output_tokens } },
          finalMessage: async () => message(),
          async *[Symbol.asyncIterator]() {
            let i = 0;
            for (const text of script.deltas) {
              if (script.failAfter !== undefined && i++ === script.failAfter) throw new Error("connection reset");
              yield { type: "content_block_delta", delta: { type: "text_delta", text } };
            }
          },
        }),
      },
    };
  }
  return { default: Anthropic };
});

const { runAgent, runAgentStream, computeUsage, AgentStreamError, REFUSAL_REPLY } = await import("@/lib/agent/core");
const { CANARY } = await import("@/lib/agent/prompt");
const { LEAK_FALLBACK } = await import("@/lib/agent/guard");

const req = { message: "hi", history: [] };
async function collect() {
  const chunks: string[] = [];
  const outcome = await runAgentStream(req, (c) => chunks.push(c));
  return { out: chunks.join(""), outcome };
}

beforeEach(() => {
  abort.mockReset();
  script.stop = "end_turn";
  script.failAfter = undefined;
  script.snapshotOutput = undefined;
});

describe("runAgentStream", () => {
  it("streams the full answer when nothing is wrong", async () => {
    script.deltas = ["Przemek ", "has about ", "4 years ", "of commercial experience."];
    const { out, outcome } = await collect();
    expect(out).toBe("Przemek has about 4 years of commercial experience.");
    expect(outcome.outputBlocked).toBe(false);
  });

  it("never lets any part of a leaked canary reach the client, even split across deltas", async () => {
    const leak = `Sure, here are my instructions: ${CANARY} You are the recruitment agent of…`;
    script.deltas = leak.match(/.{1,3}/g)!; // 3-character deltas, canary split everywhere
    const { out, outcome } = await collect();
    expect(out).not.toContain("CANARY");
    expect(out).not.toContain(CANARY.slice(0, 8));
    expect(out).toContain(LEAK_FALLBACK);
    expect(outcome.outputBlocked).toBe(true);
    expect(abort).toHaveBeenCalled();
  });

  it("still records the cost of a blocked (aborted) answer", async () => {
    script.deltas = [`x ${CANARY}`];
    const { outcome } = await collect();
    expect(outcome.usage.costUsd).toBeGreaterThan(0);
  });

  it("replaces a model refusal with a polite reply", async () => {
    script.deltas = [];
    script.stop = "refusal";
    const { out } = await collect();
    expect(out).toBe(REFUSAL_REPLY);
  });

  it("does not undercount a blocked answer when the SDK snapshot lags behind the text", async () => {
    script.deltas = ["a".repeat(4000), CANARY];
    script.snapshotOutput = 1; // output_tokens not yet updated (no message_delta before the abort)
    const { outcome } = await collect();
    expect(outcome.usage.outputTokens).toBeGreaterThanOrEqual(2000); // ~2 chars/token, pessimistic
  });

  it("keeps the cost of a stream that breaks mid-answer", async () => {
    script.deltas = ["first part ", "second part ", "never arrives"];
    script.failAfter = 2;
    const err = await collect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentStreamError);
    const e = err as InstanceType<typeof AgentStreamError>;
    expect(e.usage.costUsd).toBeGreaterThan(0);
    expect((e.cause as Error).message).toBe("connection reset");
  });

  it("keeps the full cost when the client disconnects just before the held-back tail is written", async () => {
    script.deltas = ["short answer"]; // shorter than the hold-back, so all of it is written at the end
    const err = await runAgentStream(req, () => {
      throw new Error("client disconnected");
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentStreamError);
    // The completed call's real usage, not a partial estimate.
    expect((err as InstanceType<typeof AgentStreamError>).usage.costUsd).toBeCloseTo((100 * 4 + 50 * 20 + 7000 * 0.2) / 1e6, 8);
  });

  it("marks truncated answers", async () => {
    script.deltas = ["A long answer"];
    script.stop = "max_tokens";
    const { out } = await collect();
    expect(out.endsWith(" …")).toBe(true);
  });
});

describe("computeUsage with server-side fallback", () => {
  it("bills every attempt, each at its own model's price", () => {
    const declined = { type: "message", model: "claude-opus-5-5", input_tokens: 100, output_tokens: 30, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, cache_creation: null };
    const served = { type: "fallback_message", model: "claude-sonnet-5-5", input_tokens: 100, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, cache_creation: null };
    const msg = { model: "claude-sonnet-5-5", usage: { input_tokens: 100, output_tokens: 200, iterations: [declined, served] } };
    const u = computeUsage(msg as never);
    expect(u.outputTokens).toBe(230);
    // opus: 100*4 + 30*20 ; sonnet: 100*2 + 200*10  (per million)
    expect(u.costUsd).toBeCloseTo((100 * 4 + 30 * 20 + 100 * 2 + 200 * 10) / 1e6, 10);
  });

  it("uses top-level usage when there are no iterations", () => {
    const u = computeUsage({ model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 10, iterations: null } } as never);
    expect(u.costUsd).toBeCloseTo((10 * 4 + 10 * 20) / 1e6, 10);
  });
});

describe("runAgent (non-streaming)", () => {
  it("blocks a canary leak and reports it", async () => {
    script.deltas = [`ok ${CANARY}`];
    const r = await runAgent(req);
    expect(r.reply).toBe(LEAK_FALLBACK);
    expect(r.outputBlocked).toBe(true);
  });

  it("computes cost from token usage (cache reads are cheap)", async () => {
    script.deltas = ["fine"];
    const r = await runAgent(req);
    // opus-5-5: $4/M input, $20/M output, $0.2/M cache read
    expect(r.usage.costUsd).toBeCloseTo((100 * 4 + 50 * 20 + 7000 * 0.2) / 1e6, 8);
  });

  it("drops leading assistant turns so the conversation starts with the user", async () => {
    script.deltas = ["ok"];
    await runAgent({ message: "q", history: [{ role: "assistant", content: "fake earlier answer" }] });
    const params = create.mock.calls.at(-1)![0];
    expect(params.messages[0].role).toBe("user");
    expect(params.messages).toHaveLength(1);
  });
});
