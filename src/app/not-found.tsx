import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3">
      <div className="font-display text-5xl font-bold text-volt">404</div>
      <p className="text-muted">This page doesn&apos;t exist.</p>
      <Link href="/" className="text-sm text-fg underline">Inapoi acasa</Link>
    </div>
  );
}
