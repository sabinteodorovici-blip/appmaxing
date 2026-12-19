// Serverul MCP poate fi pornit de Claude Desktop / Claude Code din orice folder:
// ne mutam in radacina proiectului si incarcam .env.local inainte de orice alt import.
import path from "node:path";
import { loadEnvConfig } from "@next/env";

const root = process.env.APPMAXING_ROOT ?? path.resolve(__dirname, "..");
process.chdir(root);
process.env.APPMAXING_ROOT = root;
loadEnvConfig(root);

// Pe stdio, stdout e rezervat protocolului MCP: orice log merge pe stderr.
console.log = console.error;
console.info = console.error;
