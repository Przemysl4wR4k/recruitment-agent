"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Markdown } from "./Markdown";

type Msg = { role: "user" | "assistant"; content: string };

const MAX_CHARS = 1000;
const HISTORY_LIMIT = 12; // must match LIMITS.historyMessages on the server

const SUGGESTIONS = [
  "Jakie ma doświadczenie komercyjne?",
  "Czego jeszcze nie umie?",
  "Jak pracuje z AI i Claude Code?",
  "Od kiedy jest dostępny i w jakiej formie?",
  "Tell me about his backend experience.",
];

export function Chat() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading");
  const [token, setToken] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => setAuth(d.authenticated ? "in" : "out"))
      .catch(() => setAuth("out"));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function login(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token.trim() }),
    });
    if (res.ok) {
      setToken("");
      setAuth("in");
    } else {
      setLoginError("Nieprawidłowy token dostępu. / Invalid access token.");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setMessages([]);
    setAuth("out");
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setBusy(true);
    const history = messages.slice(-HISTORY_LIMIT);
    setMessages((m) => [...m, { role: "user", content: message }, { role: "assistant", content: "" }]);
    setInput("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history }),
      });
      if (res.status === 401) {
        setAuth("out");
        throw new Error("Sesja wygasła. Zaloguj się ponownie. / Session expired.");
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((m) => {
          const copy = m.slice();
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = { ...last, content: last.content + chunk };
          return copy;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd. / Error.");
      // Drop the empty assistant placeholder so history stays valid.
      setMessages((m) => (m[m.length - 1]?.content === "" ? m.slice(0, -2) : m));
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

  return (
    <div className="mx-auto flex h-dvh w-full max-w-3xl flex-col px-4">
      <header className="flex items-center justify-between gap-4 border-b border-black/10 py-4 dark:border-white/10">
        <div>
          <h1 className="text-lg font-semibold">Przemysław Rak · agent rekrutacyjny</h1>
          <p className="text-sm text-neutral-500">
            Kandydat na Forward Deployed Engineer · odpowiada na podstawie CV i opisu projektów
          </p>
        </div>
        {auth === "in" && (
          <button onClick={logout} className="shrink-0 text-sm text-neutral-500 underline-offset-4 hover:underline">
            Wyloguj
          </button>
        )}
      </header>

      {auth === "loading" && <div className="flex-1" />}

      {auth === "out" && (
        <main className="flex flex-1 items-center justify-center">
          <form onSubmit={login} className="w-full max-w-sm space-y-3 rounded-2xl border border-black/10 p-6 dark:border-white/10">
            <h2 className="font-medium">Dostęp dla rekruterów</h2>
            <p className="text-sm text-neutral-500">Wpisz token dostępu otrzymany od kandydata. / Enter your access token.</p>
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full rounded-lg border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-blue-600 dark:border-white/15"
              placeholder="pr_…"
              aria-label="Token dostępu"
            />
            {loginError && <p className="text-sm text-red-600">{loginError}</p>}
            <button className="w-full rounded-lg bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50" disabled={!token.trim()}>
              Wejdź
            </button>
          </form>
        </main>
      )}

      {auth === "in" && (
        <>
          <main className="flex-1 space-y-4 overflow-y-auto py-6" aria-live="polite">
            {messages.length === 0 && (
              <div className="space-y-4">
                <p className="text-neutral-600 dark:text-neutral-300">
                  Cześć! Jestem agentem AI Przemka. Zapytaj o jego doświadczenie, projekty, umiejętności, ograniczenia
                  albo dostępność. Odpowiadam tylko na podstawie jego CV i opisu projektów, a jeśli czegoś nie wiem, mówię
                  to wprost.
                </p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void send(s)}
                      className="rounded-full border border-black/15 px-3 py-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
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
                      ? "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-blue-600 px-4 py-2.5 text-white"
                      : "max-w-[85%] rounded-2xl rounded-bl-sm bg-black/5 px-4 py-2.5 dark:bg-white/10"
                  }
                >
                  {m.role === "assistant" ? (
                    m.content ? <Markdown text={m.content} /> : <span className="animate-pulse text-neutral-500">Piszę…</span>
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
            className="border-t border-black/10 py-3 dark:border-white/10"
          >
            {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, MAX_CHARS))}
                onKeyDown={onKeyDown}
                rows={2}
                placeholder="Zadaj pytanie o kandydata… (Enter wysyła, Shift+Enter nowa linia)"
                className="flex-1 resize-none rounded-xl border border-black/15 bg-transparent px-3 py-2 outline-none focus:border-blue-600 dark:border-white/15"
                aria-label="Wiadomość"
              />
              <button
                disabled={busy || !input.trim()}
                className="rounded-xl bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "…" : "Wyślij"}
              </button>
            </div>
            <p className="mt-2 flex justify-between text-xs text-neutral-500">
              <span>Agent AI może się mylić. W razie wątpliwości: przemyslawrak8@gmail.com</span>
              <span>
                {input.length}/{MAX_CHARS}
              </span>
            </p>
          </form>
        </>
      )}
    </div>
  );
}
