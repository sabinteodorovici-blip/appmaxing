import path from "node:path";
import { Bot, Globe, Terminal } from "lucide-react";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { config } from "@/server/config";

export const metadata = { title: "Server MCP" };

const TOOLS: Array<[string, string]> = [
  ["Produse", "list_products, get_product, find_or_create_product, update_product"],
  ["Biblioteca", "list_videos, get_video, import_video (link Higgsfield sau fisier), update_videos"],
  ["Subtitrari", "get_transcript, transcribe_video, correct_transcript"],
  ["Stil", "list_templates, list_pages, list_logos"],
  ["Edit", "create_edit, update_edit, get_edit, preview_variants"],
  ["Randare", "render, list_renders, retry_render, job_status, wait_for"],
  ["Programare", "suggest_slots, preview_post, schedule_post, list_posts, get_post, cancel_post, reschedule_target"],
  ["Tot fluxul", "produce_video: import + produs + hook-uri + randari sau programare, intr-un pas"],
];

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg border border-border bg-bg-soft p-4 text-[12.5px] leading-relaxed text-fg/90">{children}</pre>;
}

export default function McpPage() {
  const script = path.join(config.root, "scripts", "mcp-stdio.sh");
  const desktop = JSON.stringify({ mcpServers: { appmaxing: { command: script } } }, null, 2);
  const httpOn = !!process.env.MCP_TOKEN;
  const base = process.env.APPMAXING_PUBLIC_URL ?? "https://domeniul-tau";
  return (
    <>
      <PageHeader title="Server MCP" subtitle="Claude urca videourile (ex. din Higgsfield), pune hook-uri si subtitrari, genereaza variante si programeaza postari." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Terminal className="h-4 w-4 text-volt" /> Claude Code (pe Mac)</span>} subtitle="Ruleaza o data in terminal, din orice folder." />
          <div className="space-y-3 p-5 text-sm">
            <Code>{`claude mcp add appmaxing --scope user -- ${script}`}</Code>
            <p className="text-muted">Worker-ul trebuie sa ruleze (<span className="font-mono">pnpm dev</span> sau <span className="font-mono">pnpm start</span>) ca importurile si randarile sa avanseze.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Bot className="h-4 w-4 text-volt" /> Claude Desktop</span>} subtitle="Settings > Developer > Edit Config, apoi reporneste Claude." />
          <div className="p-5"><Code>{desktop}</Code></div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title={<span className="flex items-center gap-2"><Globe className="h-4 w-4 text-volt" /> Prin internet (pe server)</span>}
            subtitle="Streamable HTTP, cu token."
            action={httpOn ? <Badge tone="ok">Pornit</Badge> : <Badge tone="warn">Oprit: seteaza MCP_TOKEN</Badge>}
          />
          <div className="space-y-3 p-5 text-sm">
            <Code>{`claude mcp add --transport http appmaxing ${base}/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`}</Code>
            <p className="text-muted">Pe server, importul din fisiere locale e oprit; Claude da un link direct de download (Higgsfield), iar serverul il descarca.</p>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Ce poate face Claude" />
          <ul className="divide-y divide-border">
            {TOOLS.map(([k, v]) => (
              <li key={k} className="grid grid-cols-[140px_1fr] gap-4 px-5 py-3 text-sm">
                <span className="font-medium">{k}</span>
                <span className="font-mono text-[12.5px] text-muted">{v}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
