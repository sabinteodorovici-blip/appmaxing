import { checkBasicAuth, unauthorized } from "@/server/auth";

/**
 * Parola pe toata aplicatia cand APPMAXING_PASSWORD e setat (pe server).
 * Upload-urile si /api/mcp sunt excluse aici: proxy-ul ar tine corpul cererii in memorie
 * (limita 10 MB), asa ca acele rute verifica singure autentificarea.
 */
export function proxy(req: Request) {
  if (!checkBasicAuth(req)) return unauthorized();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/|api/mcp|api/videos/upload|api/assets).*)"],
};
