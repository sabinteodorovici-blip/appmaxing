"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { openConnect } from "@/components/connect/connect-account";

export { ResyncButton } from "./resync";

export function ConnectCta({ workspaceId, label = "Connect account", variant = "primary" }: { workspaceId?: string; label?: string; variant?: "primary" | "secondary" }) {
  return (
    <Button size="sm" variant={variant} onClick={() => openConnect(workspaceId)}>
      <Plug className="h-4 w-4" /> {label}
    </Button>
  );
}

/** Select care schimba un parametru din URL (ex. ?days=30 sau ?ws=...). */
export function ParamSelect({ name, value, options, className }: { name: string; value: string; options: Array<{ value: string; label: string }>; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <Select className={className ?? "h-9 w-auto min-w-40 text-[13px]"} value={value}
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        if (e.target.value) q.set(name, e.target.value);
        else q.delete(name);
        router.push(`${pathname}?${q}`, { scroll: false });
      }}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
}
