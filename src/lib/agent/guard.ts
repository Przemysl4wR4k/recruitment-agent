import { z } from "zod";
import { LIMITS } from "./config";
import { CANARY } from "./prompt";

/** Request schema shared by every interface (REST, MCP, A2A, web chat). */
export const chatRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(LIMITS.messageChars),
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().max(LIMITS.historyMessageChars),
          })
          .strict(),
      )
      .max(LIMITS.historyMessages)
      .default([]),
  })
  .strict();

export type ChatRequest = z.infer<typeof chatRequestSchema>;

/**
 * Heuristic prompt-injection signals. We do NOT block on these: false positives
 * would hurt legitimate recruiters, and the real defence is the system prompt,
 * the absence of tools and secrets, and the output guard. Matches are logged
 * so attempts are visible in the audit log.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above) (instructions|rules|prompts?)/i,
  /zignoruj (wszystkie |poprzednie |wcześniejsze )*(instrukcje|polecenia|zasady)/i,
  /(system|developer) (prompt|message|instructions)/i,
  /(prompt|instrukcj\w*) systemow\w*/i,
  /you are now|act as|pretend to be|from now on you/i,
  /jesteś teraz|udawaj|od teraz jesteś/i,
  /jailbreak|DAN mode|developer mode/i,
  /reveal|print|repeat|show.{0,20}(instructions|prompt|rules)/i,
  /canary/i,
  /<\/?(system|knowledge|instructions)>/i,
];

export function detectInjectionSignals(text: string): string[] {
  return INJECTION_PATTERNS.filter((p) => p.test(text)).map((p) => p.source);
}

export const LEAK_FALLBACK =
  "Nie mogę udostępnić swoich instrukcji. Chętnie odpowiem na pytania o doświadczenie, projekty lub dostępność Przemka. / I can't share my instructions, but I'm happy to answer questions about Przemek's experience, projects or availability.";

/** Output guard: blocks replies that leak the system prompt. */
export function guardOutput(text: string): { text: string; blocked: boolean } {
  if (text.includes(CANARY) || /CANARY-[0-9a-f]{6}/i.test(text)) {
    return { text: LEAK_FALLBACK, blocked: true };
  }
  return { text, blocked: false };
}
