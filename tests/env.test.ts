import { afterEach, describe, expect, it, vi } from "vitest";
import { PRICING_MODELS } from "@/lib/agent/config";
import { envProblem, isAgentDisabled, parseEnv, PRICED_MODELS } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("parseEnv", () => {
  it("uses safe defaults when nothing is set (empty strings count as unset)", () => {
    expect(parseEnv({})).toEqual({
      PUBLIC_ORIGIN: undefined,
      ANTHROPIC_MODEL: "claude-opus-5-5",
      RATE_PER_MINUTE: 8,
      RATE_PER_HOUR: 60,
      DAILY_BUDGET_USD: 3,
      TOKEN_DAILY_BUDGET_USD: 1,
    });
    expect(parseEnv({ DAILY_BUDGET_USD: "  " }).DAILY_BUDGET_USD).toBe(3);
  });

  it("accepts valid overrides", () => {
    const env = parseEnv({ DAILY_BUDGET_USD: "5", TOKEN_DAILY_BUDGET_USD: "2", RATE_PER_MINUTE: "4", ANTHROPIC_MODEL: "claude-sonnet-5-5" });
    expect(env).toMatchObject({ DAILY_BUDGET_USD: 5, TOKEN_DAILY_BUDGET_USD: 2, RATE_PER_MINUTE: 4, ANTHROPIC_MODEL: "claude-sonnet-5-5" });
  });

  it("fails closed on values that would silently disable a limit", () => {
    // Number("abc") is NaN, and `spent >= NaN` is always false: the budget would stop working.
    expect(() => parseEnv({ DAILY_BUDGET_USD: "abc" })).toThrow(/DAILY_BUDGET_USD/);
    expect(() => parseEnv({ TOKEN_DAILY_BUDGET_USD: "-1" })).toThrow(/TOKEN_DAILY_BUDGET_USD/);
    expect(() => parseEnv({ RATE_PER_MINUTE: "0" })).toThrow(/RATE_PER_MINUTE/);
    expect(() => parseEnv({ RATE_PER_HOUR: "2.5" })).toThrow(/RATE_PER_HOUR/);
    expect(() => parseEnv({ DAILY_BUDGET_USD: "Infinity" })).toThrow(/DAILY_BUDGET_USD/);
  });

  it("accepts only models with a known price (otherwise the budget would be inaccurate)", () => {
    expect(() => parseEnv({ ANTHROPIC_MODEL: "gpt-4o; rm -rf /" })).toThrow(/ANTHROPIC_MODEL/);
    expect(() => parseEnv({ ANTHROPIC_MODEL: "claude-opus-5" })).toThrow(/ANTHROPIC_MODEL/);
    expect([...PRICED_MODELS].sort()).toEqual([...PRICING_MODELS].sort());
  });

  it("normalises PUBLIC_ORIGIN and rejects non-http values", () => {
    expect(parseEnv({ PUBLIC_ORIGIN: "https://agent.example/some/path" }).PUBLIC_ORIGIN).toBe("https://agent.example");
    expect(parseEnv({}).PUBLIC_ORIGIN).toBeUndefined();
    expect(() => parseEnv({ PUBLIC_ORIGIN: "javascript:alert(1)" })).toThrow(/PUBLIC_ORIGIN/);
  });

  it("never puts the offending value into the error message", () => {
    expect(() => parseEnv({ DAILY_BUDGET_USD: "secret-looking-value" })).toThrow(/^(?!.*secret-looking-value).*$/);
  });
});

describe("envProblem (health check)", () => {
  it("is null for a valid configuration and names the variable otherwise", () => {
    expect(envProblem({})).toBeNull();
    expect(envProblem({ DAILY_BUDGET_USD: "abc" })).toMatch(/DAILY_BUDGET_USD/);
  });
});

describe("isAgentDisabled (kill switch)", () => {
  it("is off by default and for anything that is not a clear 'on'", () => {
    vi.stubEnv("AGENT_DISABLED", "");
    expect(isAgentDisabled()).toBe(false);
    vi.stubEnv("AGENT_DISABLED", "false");
    expect(isAgentDisabled()).toBe(false);
  });

  it("accepts the usual spellings of 'on'", () => {
    for (const v of ["true", "TRUE", " True ", "1", "yes", "on"]) {
      vi.stubEnv("AGENT_DISABLED", v);
      expect(isAgentDisabled()).toBe(true);
    }
  });
});
