"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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

  const load = useCallback(async () => {
    const session = await fetch("/api/auth/session").then((r) => r.json());
    if (!session.authenticated) return setState("out");
    if (session.role !== "ADMIN") return setState("forbidden");
    const [t, u] = await Promise.all([fetch("/api/admin/tokens"), fetch("/api/admin/usage")]);
    if (!t.ok || !u.ok) return setError(`Błąd ładowania danych (HTTP ${t.status}/${u.status}).`);
    setTokens((await t.json()).tokens);
    setUsage(await u.json());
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
    await fetch("/api/auth/logout", { method: "POST" });
    setState("out");
  }

  if (state === "loading") return <div className="p-8 text-neutral-500">Ładowanie…</div>;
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
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Panel administratora</h1>
          <p className="text-sm text-neutral-500">Tokeny dostępu, zużycie i koszty. Bez treści rozmów (minimalizacja danych).</p>
        </div>
        <div className="flex gap-4 text-sm">
          <button onClick={() => void load()} className="underline-offset-4 hover:underline">Odśwież</button>
          <button onClick={logout} className="text-neutral-500 underline-offset-4 hover:underline">Wyloguj</button>
        </div>
      </header>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {usage && (
        <section className="rounded-2xl border border-black/10 p-5 dark:border-white/10">
          <h2 className="mb-3 font-medium">Dziś (UTC)</h2>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
            <div><dt className="text-neutral-500">Zapytania</dt><dd className="font-medium">{usage.today.requests}</dd></div>
            <div><dt className="text-neutral-500">Koszt / budżet dzienny</dt><dd className="font-medium">{usd(usage.today.cost_usd)} / {usage.today.budget_usd.toFixed(2)} $</dd></div>
            <div><dt className="text-neutral-500">Limity na token</dt><dd className="font-medium">{usage.limits.per_minute}/min, {usage.limits.per_hour}/h</dd></div>
            <div><dt className="text-neutral-500">Sygnały injection (łącznie)</dt><dd className="font-medium">{usage.injection_attempts_total}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-neutral-500">
            Statusy (łącznie): {Object.entries(usage.by_status).map(([k, v]) => `${k}: ${v}`).join(" · ") || "brak"}
          </p>
        </section>
      )}

      <section className="rounded-2xl border border-black/10 p-5 dark:border-white/10">
        <h2 className="mb-3 font-medium">Nowy token</h2>
        <form onSubmit={createToken} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            Etykieta
            <input required maxLength={80} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="np. MKM – rekruter 1" className="rounded-lg border border-black/15 bg-transparent px-3 py-1.5 dark:border-white/15" />
          </label>
          <label className="flex flex-col gap-1">
            Rola
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="rounded-lg border border-black/15 bg-transparent px-3 py-1.5 dark:border-white/15">
              <option value="REVIEWER">Recenzent</option>
              <option value="ADMIN">Admin</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Ważny (dni)
            <input type="number" min={1} max={90} value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} className="w-24 rounded-lg border border-black/15 bg-transparent px-3 py-1.5 dark:border-white/15" />
          </label>
          <label className="flex flex-col gap-1">
            Limit zapytań
            <input type="number" min={1} max={5000} value={form.max} onChange={(e) => setForm({ ...form, max: Number(e.target.value) })} className="w-28 rounded-lg border border-black/15 bg-transparent px-3 py-1.5 dark:border-white/15" />
          </label>
          <button className="rounded-lg bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-700">Utwórz</button>
        </form>
        {newToken && (
          <div className="mt-4 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm dark:bg-amber-950">
            <p className="font-medium">Token „{newToken.label}” – skopiuj teraz, nie zostanie pokazany ponownie:</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-white px-2 py-1 dark:bg-black">{newToken.token}</code>
              <button onClick={() => void navigator.clipboard.writeText(newToken.token)} className="rounded border px-2 py-1">Kopiuj</button>
              <button onClick={() => setNewToken(null)} className="rounded border px-2 py-1">Ukryj</button>
            </div>
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-2xl border border-black/10 dark:border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-black/5 dark:bg-white/5">
            <tr>
              {["Etykieta", "Prefiks", "Rola", "Ważny do", "Zapytania", "Koszt", "Ostatnio", "Status", ""].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id} className="border-t border-black/5 dark:border-white/5">
                <td className="px-3 py-2">{t.label}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.prefix}…</td>
                <td className="px-3 py-2">{t.role === "ADMIN" ? "Admin" : "Recenzent"}</td>
                <td className="px-3 py-2">{fmtDate(t.expires_at)}</td>
                <td className="px-3 py-2">{t.requests} / {t.max_requests}</td>
                <td className="px-3 py-2">{usd(t.cost_usd)}</td>
                <td className="px-3 py-2">{fmtDate(t.last_used_at)}</td>
                <td className="px-3 py-2">
                  {t.revoked_at ? <span className="text-red-600">unieważniony</span> : t.active ? <span className="text-green-600">aktywny</span> : <span className="text-neutral-500">wygasł</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  {t.active && <button onClick={() => void revoke(t)} className="text-red-600 underline-offset-4 hover:underline">Unieważnij</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {usage && (
        <section className="overflow-x-auto rounded-2xl border border-black/10 dark:border-white/10">
          <h2 className="px-3 pt-3 font-medium">Ostatnie zdarzenia (50)</h2>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="bg-black/5 dark:bg-white/5">
              <tr>
                {["Czas", "Token", "Kanał", "Status", "Koszt", "Czas odp.", "Znaki", "Injection"].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {usage.recent.map((e, i) => (
                <tr key={i} className="border-t border-black/5 dark:border-white/5">
                  <td className="px-3 py-2">{fmtDate(e.at)}</td>
                  <td className="px-3 py-2">{e.token ?? "–"}</td>
                  <td className="px-3 py-2">{e.channel}</td>
                  <td className="px-3 py-2">{e.status}</td>
                  <td className="px-3 py-2">{usd(e.cost_usd)}</td>
                  <td className="px-3 py-2">{e.latency_ms} ms</td>
                  <td className="px-3 py-2">{e.message_chars}</td>
                  <td className="px-3 py-2">{e.injection_signals > 0 ? `⚠ ${e.injection_signals}` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
