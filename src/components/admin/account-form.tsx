"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function AccountForm({ name, email, hasPassword = true }: { name: string; email: string; hasPassword?: boolean }) {
  const [n, setN] = useState(name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="grid max-w-3xl gap-5">
      <Card>
        <CardHeader title="Profile" />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Name"><Input value={n} onChange={(e) => setN(e.target.value)} /></Field>
          <Field label="Email"><Input value={email} disabled /></Field>
          <div className="flex justify-end sm:col-span-2">
            <Button variant="primary" disabled={!n.trim() || n === name} onClick={async () => {
              try { await api("/api/account", { method: "PATCH", json: { name: n } }); toast("Saved"); router.refresh(); } catch (e) { toast((e as Error).message, "error"); }
            }}>Save</Button>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Password" />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          {!hasPassword && <p className="text-sm text-muted sm:col-span-2">You signed up with Google or Facebook. Set a password if you also want to sign in with email.</p>}
          {hasPassword && <Field label="Current password"><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
          <Field label="New password" hint="at least 8 characters"><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          <div className="flex justify-end sm:col-span-2">
            <Button variant="primary" disabled={(hasPassword && !pw.current) || pw.next.length < 8} onClick={async () => {
              try { await api("/api/account", { method: "PATCH", json: { currentPassword: pw.current, newPassword: pw.next } }); toast(hasPassword ? "Password changed" : "Password set"); router.refresh(); setPw({ current: "", next: "" }); } catch (e) { toast((e as Error).message, "error"); }
            }}>{hasPassword ? "Change password" : "Set password"}</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
