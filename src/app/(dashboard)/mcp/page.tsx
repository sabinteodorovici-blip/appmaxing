import { notFound } from "next/navigation";
import { me } from "@/server/services/users";
import path from "node:path";
import { Bot, Globe, Terminal } from "lucide-react";
import { PageHeader, Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { config } from "@/server/config";

export const metadata = { title: "Claude (MCP)" };

const TOOLS: Array<[string, string]> = [
  ["Products", "list_products, get_product, find_or_create_product, update_product"],
  ["Library", "list_videos, get_video, import_video (Higgsfield link or file), update_videos"],
  ["Captions", "get_transcript, transcribe_video, correct_transcript"],
  ["Style", "list_templates, list_pages, list_logos"],
  ["Edit", "create_edit, update_edit, get_edit, preview_variants"],
  ["Render", "render, list_renders, retry_render, job_status, wait_for"],
  ["Scheduling", "suggest_slots, preview_post, schedule_post, list_posts, get_post, cancel_post, reschedule_target"],
  ["Whole flow", "produce_video: import + product + hooks + renders or scheduling, in one step"],
];

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg border border-border bg-bg-soft p-4 text-[12.5px] leading-relaxed text-fg/90">{children}</pre>;
}

export default async function McpPage() {
  const user = await me();
  if (user?.role !== "admin") notFound();
  const script = path.join(config.root, "scripts", "mcp-stdio.sh");
  const desktop = JSON.stringify({ mcpServers: { appmaxing: { command: script } } }, null, 2);
  const httpOn = !!process.env.MCP_TOKEN;
  const base = process.env.APP_URL ?? "https://your-domain";
  return (
    <>
      <PageHeader title="Claude (MCP)" subtitle="Claude uploads videos (e.g. from Higgsfield), adds hooks and captions, generates variants and schedules posts. Claude works in the admin account." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Terminal className="h-4 w-4 text-volt" /> Claude Code (on your Mac)</span>} subtitle="Run once in a terminal, from any folder." />
          <div className="space-y-3 p-5 text-sm">
            <Code>{`claude mcp add appmaxing --scope user -- ${script}`}</Code>
            <p className="text-muted">The worker must be running (<span className="font-mono">pnpm dev</span> or <span className="font-mono">pnpm start</span>) so imports and renders move forward.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Bot className="h-4 w-4 text-volt" /> Claude Desktop</span>} subtitle="Settings > Developer > Edit Config, then restart Claude." />
          <div className="p-5"><Code>{desktop}</Code></div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title={<span className="flex items-center gap-2"><Globe className="h-4 w-4 text-volt" /> Over the internet (on the server)</span>}
            subtitle="Streamable HTTP, with a token."
            action={httpOn ? <Badge tone="ok">On</Badge> : <Badge tone="warn">Off: set MCP_TOKEN</Badge>}
          />
          <div className="space-y-3 p-5 text-sm">
            <Code>{`claude mcp add --transport http appmaxing ${base}/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`}</Code>
            <p className="text-muted">On the server, importing local files is off; Claude gives a direct download link (Higgsfield) and the server downloads it.</p>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="What Claude can do" />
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
