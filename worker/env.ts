// Incarca .env.local la fel ca Next.js, inainte de orice alt import.
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
