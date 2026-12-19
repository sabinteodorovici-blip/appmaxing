"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

type Sales = { domain: string; days: number; orders: number; revenue: number; currency: string | null; byDay: Record<string, { orders: number; revenue: number }> };

/** Magazinul Shopify legat de Pagina: comenzi si vanzari pe ultimele 7 / 30 de zile. */
export function ShopifyCard({ pageId, domain, connected }: { pageId: string; domain: string | null; connected: boolean }) {
  const [sales, setSales] = useState<Sales | null>(null);
  const [days, setDays] = useState(7);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ open: false, domain: domain ?? "", token: "" });
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (!connected) return;
    let alive = true;
    api<Sales | null>(`/api/pages/${pageId}/shopify?days=${days}`)
      .then((s) => { if (alive) { setSales(s); setError(null); } })
      .catch((e) => alive && setError((e as Error).message));
    return () => { alive = false; };
  }, [connected, pageId, days]);

  const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: sales?.currency ?? "USD", maximumFractionDigits: 0 }).format(n);

  return (
    <Card className="flex flex-col">
      <CardHeader title={<span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-ok" /> Shopify</span>}
        subtitle={connected ? domain : "See the orders and sales of the store this Page sells for"}
        action={connected ? (
          <div className="flex gap-1 text-xs">
            {[7, 30].map((d) => (
              <button key={d} onClick={() => setDays(d)} className={`rounded-md px-2 py-1 ${days === d ? "bg-card-hover text-fg" : "text-muted"}`}>{d}d</button>
            ))}
          </div>
        ) : undefined} />
      <div className="flex-1 p-5">
        {connected && !form.open ? (
          error ? <p className="text-sm text-danger">{error}</p>
          : !sales ? <p className="text-sm text-muted">Loading sales...</p>
          : (
            <div>
              <div className="grid grid-cols-2 gap-4">
                <div><div className="text-xs text-subtle">Orders</div><div className="font-display text-2xl font-bold">{sales.orders}</div></div>
                <div><div className="text-xs text-subtle">Sales</div><div className="font-display text-2xl font-bold">{money(sales.revenue)}</div></div>
              </div>
              <div className="mt-4 text-xs text-subtle">Last {sales.days} days, all orders from the store (not only this Page&apos;s traffic).</div>
              <div className="mt-4 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, open: true })}>Change</Button>
                <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/pages/${pageId}/shopify`, { method: "DELETE" }); router.refresh(); }}>Disconnect</Button>
              </div>
            </div>
          )
        ) : form.open ? (
          <div className="space-y-3">
            <Field label="Store domain"><Input value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="your-store.myshopify.com" /></Field>
            <Field label="Admin API access token" hint="read_orders">
              <Input type="password" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} placeholder="shpat_..." />
            </Field>
            <p className="text-xs text-subtle">In Shopify: Settings, Apps and sales channels, Develop apps, Create an app, give it read_orders, install it and copy the Admin API access token.</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, open: false })}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={busy || !form.domain || !form.token} onClick={async () => {
                setBusy(true);
                try {
                  const r = await api<{ shop: string }>(`/api/pages/${pageId}/shopify`, { method: "POST", json: { domain: form.domain, token: form.token } });
                  toast(`Connected ${r.shop}`);
                  setForm({ ...form, open: false, token: "" });
                  router.refresh();
                } catch (e) {
                  toast((e as Error).message, "error");
                }
                setBusy(false);
              }}>Connect store</Button>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-start justify-between gap-4">
            <p className="text-sm text-muted">Link the Shopify store behind this Page to see orders and revenue next to its posts and views.</p>
            <Button size="sm" variant="secondary" onClick={() => setForm({ ...form, open: true })}>Connect Shopify</Button>
          </div>
        )}
      </div>
    </Card>
  );
}
