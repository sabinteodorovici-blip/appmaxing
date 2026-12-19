import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#16181F" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="#262A35" />
      <path d="M18 44 32 18l14 26h-8l-6-12-6 12z" fill="#B8FF3C" />
      <circle cx="46" cy="18" r="5" fill="#7C5CFF" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display text-[19px] font-bold tracking-tight">
        App<span className="text-volt">Maxing</span>
      </span>
    </span>
  );
}
