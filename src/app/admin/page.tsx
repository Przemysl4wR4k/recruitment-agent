import { connection } from "next/server";
import { AdminPanel } from "./AdminPanel";

export const metadata = { title: "Panel admina · agent rekrutacyjny" };

export default async function AdminPage() {
  // Render per request so Next.js can attach the CSP nonce from src/proxy.ts.
  await connection();
  return <AdminPanel />;
}
