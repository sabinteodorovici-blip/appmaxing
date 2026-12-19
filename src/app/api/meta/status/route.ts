import { handle, ok } from "@/server/http";
import { metaConfig, metaConfigured } from "@/server/config";
import { META_SCOPES } from "@/server/meta/accounts";

export async function GET() {
  return handle(() => {
    const c = metaConfig();
    return ok({ configured: metaConfigured(), appId: c.appId || null, version: c.version, redirectUri: c.redirectUri, scopes: META_SCOPES, usesLoginConfig: !!c.loginConfigId });
  });
}
