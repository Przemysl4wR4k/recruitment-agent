// Prisma CLI config (migrations, generate). Local secrets live in .env.local (gitignored);
// on Vercel, DATABASE_URL comes from the Neon integration.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection; fall back to the pooled URL.
    // `||`, not `??`: a blank DATABASE_URL_UNPOOLED= from the template must count as unset.
    url: process.env["DATABASE_URL_UNPOOLED"]?.trim() || process.env["DATABASE_URL"],
  },
});
