"use client";

import { useState, type FormEvent } from "react";

/** Exchanges an access token for a session cookie. Shared by the chat and the admin panel. */
export function LoginForm({ title, onSuccess }: { title: string; onSuccess: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let res: Response;
    try {
      res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
    } catch {
      // Offline, connection reset or blocked request: never leave the form stuck.
      setError("Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie. / Connection failed, please retry.");
      return;
    } finally {
      setBusy(false);
    }
    if (res.ok) {
      setToken("");
      onSuccess();
    } else if (res.status === 429) {
      setError("Zbyt wiele nieudanych prób. Spróbuj ponownie za kilka minut. / Too many attempts, try again in a few minutes.");
    } else {
      setError("Nieprawidłowy, wygasły lub unieważniony token. / Invalid, expired or revoked token.");
    }
  }

  return (
    <form
      onSubmit={submit}
      className="w-full max-w-sm space-y-3 rounded-3xl border border-white/10 bg-[#0a0f18]/80 p-6 shadow-2xl shadow-black/40 backdrop-blur"
    >
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-neutral-400">Wpisz token dostępu otrzymany od kandydata. / Enter your access token.</p>
      <input
        type="password"
        autoComplete="off"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-neutral-100 outline-none focus:border-blue-500"
        placeholder="pr_…"
        aria-label="Token dostępu"
      />
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button
        className="w-full rounded-xl bg-blue-600 px-3 py-2 font-medium text-white transition hover:bg-blue-500 disabled:opacity-40"
        disabled={!token.trim() || busy}
      >
        {busy ? "…" : "Wejdź"}
      </button>
    </form>
  );
}
