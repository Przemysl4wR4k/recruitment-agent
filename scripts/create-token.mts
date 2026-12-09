// Bootstrap / CLI token creation (the admin panel does the same over HTTPS).
// Usage: npm run token -- --label "Owner" --role ADMIN --days 60 --max 2000
// The raw token is written to .local/<slug>.token (gitignored) and NEVER printed.
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    label: { type: "string" },
    role: { type: "string", default: "REVIEWER" },
    days: { type: "string", default: "45" },
    max: { type: "string", default: "300" },
  },
});

if (!values.label) throw new Error("--label is required");
const role = values.role === "ADMIN" ? "ADMIN" : "REVIEWER";

const { createAccessToken } = await import("../src/lib/tokens");
const created = await createAccessToken({
  label: values.label,
  role,
  expiresInDays: Number(values.days),
  maxRequests: Number(values.max),
});

const slug = values.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
// Owner-only permissions on POSIX (on Windows the user profile ACLs apply).
mkdirSync(".local", { recursive: true, mode: 0o700 });
writeFileSync(`.local/${slug}.token`, created.rawToken, { mode: 0o600 });
console.log(`Created ${role} token "${values.label}" (id ${created.id}), expires ${created.expiresAt.toISOString()}`);
console.log(`Raw token saved to .local/${slug}.token. It is not stored anywhere else.`);
process.exit(0);
