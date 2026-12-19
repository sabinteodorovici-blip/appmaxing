import { cn } from "@/lib/utils";
import Link from "next/link";
import type { ComponentProps } from "react";

const variants = {
  primary: "bg-volt text-[#0E0F14] hover:bg-[#c8ff66] font-semibold shadow-[0_0_0_1px_rgb(184_255_60/0.4),0_8px_24px_-8px_rgb(184_255_60/0.45)]",
  secondary: "bg-card border border-border text-fg hover:bg-card-hover hover:border-border-strong",
  ghost: "text-muted hover:text-fg hover:bg-card",
  violet: "bg-violet text-white hover:bg-[#8d72ff] font-semibold",
  danger: "bg-transparent border border-danger/40 text-danger hover:bg-danger/10",
} as const;

const sizes = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
  icon: "h-9 w-9 justify-center",
} as const;

type Common = { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function buttonClass({ variant = "secondary", size = "md" }: Common = {}, className?: string) {
  return cn(
    "inline-flex items-center rounded-lg transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & Common) {
  return <button className={buttonClass({ variant, size }, className)} {...props} />;
}

export function LinkButton({ variant, size, className, ...props }: ComponentProps<typeof Link> & Common) {
  return <Link className={buttonClass({ variant, size }, className)} {...props} />;
}
