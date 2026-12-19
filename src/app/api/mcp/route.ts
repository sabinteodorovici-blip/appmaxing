import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createAppMaxingMcp } from "@/server/mcp/server";
import { checkBearer } from "@/server/auth";

/**
 * Server MCP prin HTTP (Streamable HTTP, fara sesiuni): pentru cand aplicatia ruleaza pe server
 * si Claude se conecteaza de la distanta. Dezactivat pana setezi MCP_TOKEN.
 * Client: URL https://<domeniu>/api/mcp, header "Authorization: Bearer <MCP_TOKEN>".
 */
async function handler(req: Request) {
  const token = process.env.MCP_TOKEN;
  if (!token) return Response.json({ error: "Endpoint-ul MCP e oprit. Seteaza MCP_TOKEN in .env.local." }, { status: 404 });
  if (!checkBearer(req, token)) return Response.json({ error: "Token MCP invalid" }, { status: 401 });

  const server = createAppMaxingMcp({
    allowLocalPaths: false,
    publicUrl: process.env.APPMAXING_PUBLIC_URL ?? new URL(req.url).origin,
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
