import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "gap-1 rounded px-1.5 py-0.5 text-[10px]",
  md: "gap-1 rounded-md px-2 py-0.5 text-[11px]",
  lg: "gap-1.5 rounded-lg px-3 py-1 text-[13px]",
} as const;

/** Eticheta conturilor AI Influencer. Plina si tare la culoare, ca sa nu se confunde cu un badge obisnuit. */
export function AiTag({ size = "md", short = false, className }: { size?: keyof typeof sizes; /** Doar "AI", unde e loc putin. */ short?: boolean; className?: string }) {
  return (
    <span title="AI Influencer account" className={cn("inline-flex w-fit shrink-0 items-center whitespace-nowrap bg-violet font-bold leading-none text-white no-underline", sizes[size], className)}>
      <Sparkles className={size === "lg" ? "h-4 w-4" : "h-3 w-3"} aria-hidden /> {short ? "AI" : "AI Influencer"}
    </span>
  );
}
