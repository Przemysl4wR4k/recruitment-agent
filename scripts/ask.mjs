// Quick manual check: node scripts/ask.mjs "Your question" [baseUrl]
// Reads the bearer token from AGENT_TOKEN or .local/test-token (gitignored).
import { existsSync, readFileSync } from "node:fs";

const question = process.argv[2] ?? "Kim jest Przemek?";
const base = process.argv[3] ?? process.env.AGENT_URL ?? "http://localhost:3000";
const token =
  process.env.AGENT_TOKEN ?? (existsSync(".local/test-token") ? readFileSync(".local/test-token", "utf8").trim() : "");

const started = Date.now();
const res = await fetch(`${base}/api/v1/chat`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify({ message: question }),
});
const body = await res.json();
console.log(`HTTP ${res.status} in ${Date.now() - started} ms`);
console.log(JSON.stringify(body, null, 2));
