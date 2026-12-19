"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function NewEditButton({ videoId, disabled }: { videoId: string; disabled?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="primary" disabled={disabled || busy} onClick={async () => {
      setBusy(true);
      try {
        const e = await api<{ id: string }>(`/api/videos/${videoId}/edits`, { method: "POST", json: {} });
        router.push(`/editor/${e.id}`);
      } catch (err) {
        toast((err as Error).message, "error");
        setBusy(false);
      }
    }}>
      <Clapperboard className="h-4 w-4" /> New edit
    </Button>
  );
}

export function TranscribeButton({ videoId }: { videoId: string }) {
  const router = useRouter();
  return (
    <Button variant="secondary" size="sm" onClick={async () => {
      await api(`/api/videos/${videoId}/transcribe`, { method: "POST" });
      router.refresh();
    }}>
      <Wand2 className="h-3.5 w-3.5" /> Transcribe now
    </Button>
  );
}
