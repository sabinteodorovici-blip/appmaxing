"use client";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";

export function NewTemplateButton() {
  const router = useRouter();
  return (
    <Button variant="primary" onClick={async () => {
      const t = await api<{ id: string }>("/api/templates", { method: "POST", json: { name: "New template" } });
      router.push(`/templates/${t.id}`);
    }}><Plus className="h-4 w-4" /> New template</Button>
  );
}

export function DuplicateTemplateButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Button size="sm" variant="ghost" onClick={async (e) => {
      e.preventDefault();
      const t = await api<{ id: string }>(`/api/templates/${id}/duplicate`, { method: "POST" });
      router.push(`/templates/${t.id}`);
    }}><Copy className="h-3.5 w-3.5" /> Duplicate</Button>
  );
}
