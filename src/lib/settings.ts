import { parseEnv } from "./env";

/** Validated settings. Throws at import on a malformed value, so model calls fail closed. */
export const ENV = parseEnv(process.env);
