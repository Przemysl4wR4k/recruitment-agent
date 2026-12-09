import { describe, expect, it } from "vitest";
import { priceFor } from "@/lib/agent/config";

describe("priceFor (the model id reported in responses)", () => {
  it("prices the configured models exactly", () => {
    expect(priceFor("claude-opus-5-5").output).toBe(20);
    expect(priceFor("claude-haiku-5-5").output).toBe(0.5);
  });

  it("maps dated snapshot ids to their family, not to the fallback price", () => {
    expect(priceFor("claude-haiku-5-5-20261001")).toEqual(priceFor("claude-haiku-5-5"));
    expect(priceFor("claude-sonnet-5-5-20261001")).toEqual(priceFor("claude-sonnet-5-5"));
    // Longest prefix wins: an Opus 5.5 snapshot is not priced as Opus 5.
    expect(priceFor("claude-opus-5-5-20261001")).toEqual(priceFor("claude-opus-5-5"));
    expect(priceFor("claude-opus-5-20260601").output).toBe(25);
  });

  it("prices refusal-fallback models at their own (higher) rates", () => {
    expect(priceFor("claude-opus-4-8")).toMatchObject({ input: 5, output: 25 });
  });

  it("prices an unknown model at the highest known rate of every kind", () => {
    const p = priceFor("some-future-model");
    expect(p.output).toBe(25);
    expect(p.input).toBe(5);
  });
});
