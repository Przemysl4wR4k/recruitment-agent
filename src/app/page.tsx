import { connection } from "next/server";
import { Chat } from "./components/Chat";

export default async function Home() {
  // Render per request so Next.js can attach the CSP nonce from src/proxy.ts.
  await connection();
  return <Chat />;
}
