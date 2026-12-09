"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { LoginForm } from "./LoginForm";
import { Markdown } from "./Markdown";
import { ProfileCard } from "./ProfileCard";

type Msg = { role: "user" | "assistant"; content: string };

const MAX_CHARS = 1000;
const HISTORY_LIMIT = 12; // must match LIMITS.historyMessages on the server
const HISTORY_MESSAGE_CHARS = 4000; // must match LIMITS.historyMessageChars
const BODY_BUDGET_BYTES = 56_000; // below LIMITS.bodyBytes (64 000), leaves room for the new message

/** History the server will accept: recent turns, each trimmed, oldest dropped until the body fits. */
function boundedHistory(messages: Msg[]): Msg[] {
  const history = messages
    .slice(-HISTORY_LIMIT)
    .map((m) => ({ role: m.role, content: m.content.slice(0, HISTORY_MESSAGE_CHARS) }));
  const bytes = () => new TextEncoder().encode(JSON.stringify(history)).length;
  while (history.length > 0 && bytes() > BODY_BUDGET_BYTES) history.shift();
  return history;
}

// User-facing texts for API error codes (the API itself answers in English for agents).
const ERROR_TEXT: Record<string, string> = {
  rate_limited: "Za dużo pytań w krótkim czasie. Spróbuj za chwilę. / Too many requests, please wait a moment.",
  quota_exceeded:
    "Limit pytań dla tego tokenu został wykorzystany. Napisz do kandydata: przemyslawrak8@gmail.com. / This token's question limit is used up.",
  budget_exceeded: "Dzienny limit kosztów agenta został osiągnięty. Spróbuj jutro. / Daily cost limit reached, try tomorrow.",
  agent_disabled: "Agent jest chwilowo wyłączony. / The agent is temporarily disabled.",
  upstream_rate_limited: "Dostawca modelu jest przeciążony. Spróbuj za chwilę. / The model provider is busy.",
  upstream_error: "Błąd po stronie dostawcy modelu. Spróbuj ponownie. / Model provider error, please retry.",
};

const SUGGESTIONS = [
  "Jakie ma doświadczenie komercyjne?",
  "Czego jeszcze nie umie?",
  "Jak pracuje z AI i Claude Code?",
  "Od kiedy jest dostępny i w jakiej formie?",
  "Tell me about his backend experience.",
];

export function Chat() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => setAuth(d.authenticated ? "in" : "out"))
      .catch(() => setAuth("out"));
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [messages]);

  async function logout() {
    // Stop the answer in progress first, so none of its chunks land after the reset.
    requestId.current++;
    activeRequest.current?.abort();
    await fetch("/api/auth/logout", { method: "POST" });
    setMessages([]);
    setInput("");
    setError(null);
    setAuth("out");
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setBusy(true);
    const id = ++requestId.current;
    const controller = new AbortController();
    activeRequest.current = controller;
    const history = boundedHistory(messages);
    setMessages((m) => [...m, { role: "user", content: message }, { role: "assistant", content: "" }]);
    setInput("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history }),
        signal: controller.signal,
      });
      if (res.status === 401) {
        setAuth("out");
        throw new Error("Sesja wygasła lub token został unieważniony. Zaloguj się ponownie. / Session expired or token revoked.");
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        const code: string | undefined = data?.error?.code;
        throw new Error((code && ERROR_TEXT[code]) ?? data?.error?.message ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((m) => {
          // Ignore chunks from a request that was cancelled (logout) or superseded.
          const last = m[m.length - 1];
          if (requestId.current !== id || last?.role !== "assistant") return m;
          return [...m.slice(0, -1), { ...last, content: last.content + chunk }];
        });
      }
    } catch (err) {
      if (requestId.current !== id) return; // cancelled by logout: nothing to report or restore
      setError(err instanceof Error ? err.message : "Błąd. / Error.");
      // Drop the empty assistant placeholder so history stays valid, and give the text back.
      setMessages((m) => (m[m.length - 1]?.content === "" ? m.slice(0, -2) : m));
      setInput(message);
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  const card = "rounded-3xl border border-white/10 bg-[#0a0f18]/80 shadow-2xl shadow-black/40 backdrop-blur";

  return (
    <div className="relative min-h-dvh overflow-hidden bg-grid">
      <div className="glow pointer-events-none absolute inset-0" aria-hidden />

      {auth === "loading" && <div className="min-h-dvh" />}

      {auth === "out" && (
        <main className="relative flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
          <div className="text-center">
            <span className="rounded-full border border-blue-500/30 bg-blue-600/15 px-3 py-1 text-xs text-blue-200">
              Agent rekrutacyjny
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white">Porozmawiaj z agentem kandydata</h1>
            <p className="mt-2 text-sm text-neutral-400">Dostęp tylko dla rekruterów, z tokenem od kandydata.</p>
          </div>
          <LoginForm title="Dostęp dla rekruterów" onSuccess={() => setAuth("in")} />
        </main>
      )}

      {auth === "in" && (
        <div className="relative mx-auto grid max-w-6xl gap-5 px-4 py-5 lg:h-dvh lg:grid-cols-[340px_1fr]">
          {/* Summary: sidebar on desktop, collapsible on mobile */}
          <aside className={`${card} p-6 lg:overflow-y-auto`}>
            <details className="lg:hidden">
              <summary className="cursor-pointer list-none text-sm text-neutral-300">
                <span className="font-semibold text-white">Przemysław Rak</span> · pokaż podsumowanie ▾
              </summary>
              <div className="mt-5">
                <ProfileCard />
              </div>
            </details>
            <div className="hidden lg:block">
              <ProfileCard />
            </div>
          </aside>

          <section className={`${card} flex min-h-[80dvh] flex-col overflow-hidden lg:min-h-0`}>
            <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-500" />
                </span>
                <div>
                  <h1 className="text-sm font-semibold text-white">Rozmowa z agentem</h1>
                  <p className="text-xs text-neutral-400">Odpowiada tylko na podstawie CV i opisu projektów</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden rounded-full border border-white/10 px-2.5 py-1 font-mono text-[11px] text-neutral-400 sm:inline">
                  Claude Opus 5.5
                </span>
                <button onClick={logout} className="text-xs text-neutral-400 underline-offset-4 hover:text-white hover:underline">
                  Wyloguj
                </button>
              </div>
            </header>

            <main className="flex-1 space-y-4 overflow-y-auto px-5 py-6" role="log" aria-live="polite" aria-label="Rozmowa">
              {messages.length === 0 && (
                <div className="space-y-5">
                  <p className="max-w-xl text-neutral-300">
                    Cześć! Jestem agentem AI Przemka. Zapytaj o jego doświadczenie, projekty, umiejętności, ograniczenia
                    albo dostępność. Jeśli czegoś nie wiem, mówię to wprost.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        onClick={() => void send(s)}
                        className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-sm text-neutral-200 transition hover:border-blue-500/50 hover:bg-blue-600/10"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div
                    className={
                      m.role === "user"
                        ? "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-blue-600 px-4 py-2.5 text-white shadow-lg shadow-blue-900/30"
                        : "max-w-[85%] rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.04] px-4 py-3 text-neutral-200"
                    }
                  >
                    {m.role === "assistant" ? (
                      m.content ? <Markdown text={m.content} /> : <span className="animate-pulse text-neutral-400">Piszę…</span>
                    ) : (
                      m.content
                    )}
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </main>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(input);
              }}
              className="border-t border-white/10 px-5 py-4"
            >
              {error && <p role="alert" className="mb-2 text-sm text-red-400">{error}</p>}
              <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-black/30 p-2 focus-within:border-blue-500/60">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value.slice(0, MAX_CHARS))}
                  onKeyDown={onKeyDown}
                  rows={2}
                  placeholder="Zadaj pytanie o kandydata… (Enter wysyła, Shift+Enter nowa linia)"
                  className="flex-1 resize-none bg-transparent px-2 py-1.5 text-neutral-100 outline-none placeholder:text-neutral-400"
                  aria-label="Wiadomość"
                />
                <button
                  disabled={busy || !input.trim()}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:opacity-40"
                >
                  {busy ? <span aria-label="Wysyłanie">…</span> : "Wyślij"}
                </button>
              </div>
              <p className="mt-2 flex justify-between text-[11px] text-neutral-400">
                <span>Agent AI może się mylić. W razie wątpliwości: przemyslawrak8@gmail.com</span>
                <span className="font-mono">
                  {input.length}/{MAX_CHARS}
                </span>
              </p>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
