"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LoginForm } from "../components/LoginForm";

type TokenRow = {
  id: string;
  label: string;
  prefix: string;
  role: "REVIEWER" | "ADMIN";
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  max_requests: number;
  requests: number;
  cost_usd: number;
  last_used_at: string | null;
  active: boolean;
};

type Usage = {
  today: { requests: number; cost_usd: number; budget_usd: number };
  limits: { per_minute: number; per_hour: number };
  by_status: Record<string, number>;
  injection_attempts_total: number;
  recent: {
    at: string;
    token: string | null;
    channel: string;
    status: string;
    cost_usd: number;
    latency_ms: number;
    message_chars: number;
    injection_signals: number;
  }[];
};

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short" }) : "–");
const usd = (n: number) => `${n.toFixed(4)} $`;

export function AdminPanel() {
  const [state, setState] = useState<"loading" | "out" | "forbidden" | "in">("loading");
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newToken, setNewToken] = useState<{ label: string; token: string } | null>(null);
  const [form, setForm] = useState({ label: "", role: "REVIEWER", days: 45, max: 300 });

  // Bumped on logout: a load that started before it must not bring the dashboard back.
  const generation = useRef(0);

  const load = useCallback(async () => {
    const gen = generation.current;
    const stale = () => gen !== generation.current;
    const session = await fetch("/api/auth/session").then((r) => r.json());
    if (stale()) return;
    if (!session.authenticated) return setState("out");
    if (session.role !== "ADMIN") return setState("forbidden");
    const [t, u] = await Promise.all([fetch("/api/admin/tokens"), fetch("/api/admin/usage")]);
    if (stale()) return;
    if (!t.ok || !u.ok) return setError(`Błąd ładowania danych (HTTP ${t.status}/${u.status}).`);
    const [tokensData, usageData] = await Promise.all([t.json(), u.json()]);
    if (stale()) return;
    setTokens(tokensData.tokens);
    setUsage(usageData);
    setState("in");
  }, []);

  useEffect(() => {
    // Initial data load on mount; setState happens after the awaited fetches.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function createToken(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/admin/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: form.label, role: form.role, expires_in_days: form.days, max_requests: form.max }),
    });
    const data = await res.json();
    if (!res.ok) return setError(data?.error?.message ?? `HTTP ${res.status}`);
    setNewToken({ label: form.label, token: data.token });
    setForm((f) => ({ ...f, label: "" }));
    void load();
  }

  async function revoke(row: TokenRow) {
    if (!confirm(`Unieważnić token „${row.label}”? Wszystkie jego sesje przestaną działać od razu.`)) return;
    const res = await fetch(`/api/admin/tokens/${row.id}/revoke`, { method: "POST" });
    if (!res.ok) setError((await res.json())?.error?.message ?? `HTTP ${res.status}`);
    void load();
  }

  async function logout() {
    generation.current++;
    // Clear everything sensitive, above all a raw token that was shown once.
    setNewToken(null);
    setTokens([]);
    setUsage(null);
    setError(null);
    await fetch("/api/auth/logout", { method: "POST" });
    setState("out");
  }

  if (state === "loading") return <div className="p-8 text-neutral-400">Ładowanie…</div>;
  if (state === "out")
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <LoginForm title="Panel administratora" onSuccess={() => void load()} />
      </main>
    );
  if (state === "forbidden")
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-4 text-center">
        <p>Ten token nie ma uprawnień administratora.</p>
        <button onClick={logout} className="text-sm underline">Wyloguj</button>
      </main>
    );

  return (
    <div className="relative min-h-dvh bg-grid"><div className="glow pointer-events-none absolute inset-0" aria-hidden /><main className="relative mx-auto max-w-6xl space-y-8 px-4 py-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Panel administratora</h1>
          <p className="text-sm text-neutral-400">Tokeny dostępu, zużycie i koszty. Bez treści rozmów (minimalizacja danych).</p>
        </div>
        <div className="flex gap-4 text-sm">
          <button onClick={() => void load()} className="underline-offset-4 hover:underline">Odśwież</button>
          <button onClick={logout} className="text-neutral-400 underline-offset-4 hover:underline">Wyloguj</button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      {usage && (
        <section className="rounded-3xl border border-white/10 bg-[#0d1422]/90 shadow-2xl shadow-black/40 backdrop-blur p-5">
          <h2 className="mb-3 font-medium">Dziś (UTC)</h2>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
            <div><dt className="text-neutral-400">Zapytania</dt><dd className="font-medium">{usage.today.requests}</dd></div>
            <div><dt className="text-neutral-400">Koszt / budżet dzienny</dt><dd className="font-medium">{usd(usage.today.cost_usd)} / {usage.today.budget_usd.toFixed(2)} $</dd></div>
            <div><dt className="text-neutral-400">Limity na token</dt><dd className="font-medium">{usage.limits.per_minute}/min, {usage.limits.per_hour}/h</dd></div>
            <div><dt className="text-neutral-400">Sygnały injection (łącznie)</dt><dd className="font-medium">{usage.injection_attempts_total}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-neutral-400">
            Statusy (łącznie): {Object.entries(usage.by_status).map(([k, v]) => `${k}: ${v}`).join(" · ") || "brak"}
          </p>
        </section>
      )}

      <section className="rounded-3xl border border-white/10 bg-[#0d1422]/90 shadow-2xl shadow-black/40 backdrop-blur p-5">
        <h2 className="mb-3 font-medium">Nowy token</h2>
        <form onSubmit={createToken} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            Etykieta
            <input required maxLength={80} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="np. MKM – rekruter 1" className="rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-neutral-100 focus:border-blue-500 focus:outline-none" />
          </label>
          <label className="flex flex-col gap-1">
            Rola
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-neutral-100 focus:border-blue-500 focus:outline-none">
              <option value="REVIEWER">Recenzent</option>
              <option value="ADMIN">Admin</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Ważny (dni)
            <input type="number" min={1} max={90} value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} className="w-24 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-neutral-100 focus:border-blue-500 focus:outline-none" />
          </label>
          <label className="flex flex-col gap-1">
            Limit zapytań
            <input type="number" min={1} max={5000} value={form.max} onChange={(e) => setForm({ ...form, max: Number(e.target.value) })} className="w-28 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-neutral-100 focus:border-blue-500 focus:outline-none" />
          </label>
          <button className="rounded-lg bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-700">Utwórz</button>
        </form>
        {newToken && (
          <div role="status" className="mt-4 rounded-lg border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-100">
            <p className="font-medium">Token „{newToken.label}” – skopiuj teraz, nie zostanie pokazany ponownie:</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-black/50 px-2 py-1">{newToken.token}</code>
              <button onClick={() => void navigator.clipboard.writeText(newToken.token)} className="rounded border border-white/20 px-2 py-1 hover:bg-white/10">Kopiuj</button>
              <button onClick={() => setNewToken(null)} className="rounded border border-white/20 px-2 py-1 hover:bg-white/10">Ukryj</button>
            </div>
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1422]/90 shadow-2xl shadow-black/40 backdrop-blur">
        <table className="w-full text-left text-sm"><caption className="sr-only">Tokeny dostępu</caption>
          <thead className="bg-white/[0.07] text-neutral-200">
            <tr>
              {["Etykieta", "Prefiks", "Rola", "Ważny do", "Zapytania", "Koszt", "Ostatnio", "Status", ""].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id} className="border-t border-white/[0.08] text-neutral-200 transition-colors hover:bg-blue-500/10">
                <td className="px-3 py-2">{t.label}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.prefix}…</td>
                <td className="px-3 py-2">{t.role === "ADMIN" ? "Admin" : "Recenzent"}</td>
                <td className="px-3 py-2">{fmtDate(t.expires_at)}</td>
                <td className="px-3 py-2">{t.requests} / {t.max_requests}</td>
                <td className="px-3 py-2">{usd(t.cost_usd)}</td>
                <td className="px-3 py-2">{fmtDate(t.last_used_at)}</td>
                <td className="px-3 py-2">
                  {t.revoked_at ? <span className="text-red-400">unieważniony</span> : t.active ? <span className="text-emerald-400">aktywny</span> : <span className="text-neutral-400">wygasł</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  {t.active && <button onClick={() => void revoke(t)} aria-label={`Unieważnij token ${t.label}`} className="text-red-400 underline-offset-4 hover:underline">Unieważnij</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {usage && (
        <section className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1422]/90 shadow-2xl shadow-black/40 backdrop-blur">
          <h2 id="events-h" className="px-3 pt-3 font-medium">Ostatnie zdarzenia (50)</h2>
          <table aria-labelledby="events-h" className="mt-2 w-full text-left text-sm">
            <thead className="bg-white/[0.07] text-neutral-200">
              <tr>
                {["Czas", "Token", "Kanał", "Status", "Koszt", "Czas odp.", "Znaki", "Injection"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {usage.recent.map((e, i) => (
                <tr key={i} className="border-t border-white/[0.08] text-neutral-200 transition-colors hover:bg-blue-500/10">
                  <td className="px-3 py-2">{fmtDate(e.at)}</td>
                  <td className="px-3 py-2">{e.token ?? "–"}</td>
                  <td className="px-3 py-2">{e.channel}</td>
                  <td className="px-3 py-2">{e.status}</td>
                  <td className="px-3 py-2">{usd(e.cost_usd)}</td>
                  <td className="px-3 py-2">{e.latency_ms} ms</td>
                  <td className="px-3 py-2">{e.message_chars}</td>
                  <td className="px-3 py-2">{e.injection_signals > 0 ? <span className="text-amber-300">⚠ {e.injection_signals}</span> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      </main>
    </div>
  );
}
