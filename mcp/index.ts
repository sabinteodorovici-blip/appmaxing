import "./env";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAppMaxingMcp } from "@/server/mcp/server";
import { getDb } from "@/server/db/client";
import { seedTemplates } from "@/server/services/templates";
import { adminUid, setDefaultOwner } from "@/server/scope";

async function main() {
  getDb();
  // Claude lucreaza in contul adminului (primul cont creat pe site).
  const owner = await adminUid();
  if (!owner) console.error("[mcp] atentie: nu exista inca un cont admin; creeaza-l pe /signup");
  setDefaultOwner(owner);
  await seedTemplates();
  const server = createAppMaxingMcp({ allowLocalPaths: true, publicUrl: process.env.APP_URL ?? "http://localhost:3000" });
  await server.connect(new StdioServerTransport());
  console.error("[mcp] AppMaxing MCP pornit pe stdio");
}

main().catch((e) => {
  console.error("[mcp] eroare la pornire:", e);
  process.exit(1);
});
