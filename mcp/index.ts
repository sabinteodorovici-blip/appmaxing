import "./env";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAppMaxingMcp } from "@/server/mcp/server";
import { getDb } from "@/server/db/client";
import { seedTemplates } from "@/server/services/templates";

async function main() {
  getDb();
  seedTemplates();
  const server = createAppMaxingMcp({ allowLocalPaths: true, publicUrl: process.env.APPMAXING_PUBLIC_URL ?? "http://localhost:3000" });
  await server.connect(new StdioServerTransport());
  console.error("[mcp] AppMaxing MCP pornit pe stdio");
}

main().catch((e) => {
  console.error("[mcp] eroare la pornire:", e);
  process.exit(1);
});
