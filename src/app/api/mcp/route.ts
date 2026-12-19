import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createAppMaxingMcp } from "@/server/mcp/server";
import { checkBearer } from "@/server/auth";
import { adminUid, runAs } from "@/server/scope";

/**
 * Server MCP prin HTTP (Streamable HTTP, fara sesiuni): pentru cand aplicatia ruleaza pe server
 * si Claude se conecteaza de la distanta. Dezactivat pana setezi MCP_TOKEN.
 * Client: URL https://<domeniu>/api/mcp, header "Authorization: Bearer <MCP_TOKEN>".
 */
async function handler(req: Request) {
  const token = process.env.MCP_TOKEN;
  if (!token) return Response.json({ error: "The MCP endpoint is off. Set MCP_TOKEN." }, { status: 404 });
  if (!checkBearer(req, token)) return Response.json({ error: "Invalid MCP token" }, { status: 401 });

  // Claude lucreaza in contul adminului.
  const owner = await adminUid();
  if (!owner) return Response.json({ error: "Create the admin account first (/signup)." }, { status: 409 });
  return runAs(owner, () => serve(req));
}

async function serve(req: Request) {
  const server = createAppMaxingMcp({
    allowLocalPaths: false,
    publicUrl: process.env.APP_URL ?? new URL(req.url).origin,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Raspunsul JSON e deja construit; inchidem conexiunea interna dupa trimitere.
    queueMicrotask(() => void server.close());
  }
}

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const maxDuration = 300;
