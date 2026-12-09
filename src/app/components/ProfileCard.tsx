import type { ReactNode } from "react";

/**
 * Static "at a glance" summary shown next to the chat (only after sign-in).
 * Facts must stay consistent with knowledge/profile.md.
 */
function Pill({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "blue" }) {
  return (
    <span
      className={
        tone === "blue"
          ? "rounded-full border border-blue-500/30 bg-blue-600/15 px-2.5 py-1 text-xs text-blue-200"
          : "rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-neutral-300"
      }
    >
      {children}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-400">{title}</h3>
      {children}
    </section>
  );
}

function Row({ title, sub, when }: { title: string; sub: string; when: string }) {
  return (
    <li className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-neutral-100">{title}</p>
        <p className="text-xs text-neutral-400">{sub}</p>
      </div>
      <span className="shrink-0 pt-0.5 font-mono text-[11px] text-neutral-400">{when}</span>
    </li>
  );
}

export function ProfileCard() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Pill tone="blue">Agent AI · kandydat FDE</Pill>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Przemysław Rak</h2>
          <p className="text-sm text-neutral-400">Frontend Developer → Forward Deployed Engineer</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Dostępny od zaraz
          </span>
          <Pill>Szczecinek · zdalnie / hybrydowo / stacjonarnie</Pill>
          <Pill>UoP lub B2B</Pill>
        </div>
      </div>

      <Section title="Doświadczenie · ~4 lata etatu + staże">
        <ul className="space-y-3">
          <Row title="AirSlate (Instapage)" sub="Frontend Developer · SaaS, integracje, AI w produkcie" when="11.2024–06.2026" />
          <Row title="Samsung Electronics Polska" sub="Frontend Developer · narzędzia wewnętrzne" when="04.2022–10.2024" />
          <Row title="Volvo Poland, Hilo Solutions" sub="Staże · Software Engineer" when="2021–2022" />
        </ul>
      </Section>

      <Section title="Wykształcenie · Politechnika Wrocławska">
        <ul className="space-y-3">
          <Row title="Magister informatyki" sub="Computer Science, M.Sc." when="2021–2023" />
          <Row title="Inżynier informatyki" sub="Computer Science, B.Eng." when="2017–2021" />
        </ul>
      </Section>

      <Section title="Mocne strony">
        <ul className="space-y-1.5 text-sm text-neutral-300">
          <li>• Integracje z SDK i API firm trzecich</li>
          <li>• Komunikacja z vendorami i działami (EN C1)</li>
          <li>• Codzienna praca z Claude Code</li>
          <li>• Testy A/B, analityka, wydajność frontendu</li>
          <li>• Odpowiedzialność za zadanie od A do Z</li>
        </ul>
      </Section>

      <Section title="Stack">
        <div className="flex flex-wrap gap-1.5">
          {["Angular (w tym Signals)", "TypeScript", "RxJS / NgRx", "Jest", "Node.js (podst.)", "Claude Code"].map((s) => (
            <Pill key={s}>{s}</Pill>
          ))}
        </div>
      </Section>

      <div className="space-y-1 border-t border-white/10 pt-4 text-xs text-neutral-400">
        <p>
          <a className="hover:text-white" href="mailto:przemyslawrak8@gmail.com">przemyslawrak8@gmail.com</a>
        </p>
        <p>
          <a className="hover:text-white" href="https://github.com/Przemysl4wR4k" target="_blank" rel="noreferrer noopener">
            github.com/Przemysl4wR4k
          </a>
        </p>
      </div>
    </div>
  );
}
