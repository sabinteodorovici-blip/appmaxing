/**
 * Verifica din afara, ca un client, daca un magazin Shopify merge: pagina produsului si checkout-ul.
 * Checkout-ul se deschide cu un link de cos (/cart/VARIANTA:1) si se opreste acolo: fara date de client, fara plata.
 */
export type CheckResult = { status: "ok" | "down" | "unknown"; reason?: string };

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const TIMEOUT_MS = 12_000;

/** Raspunsuri care spun ca am fost limitati ca robot, nu ca magazinul e cazut. */
const isBlocked = (status: number) => [401, 403, 429, 430].includes(status);

/** GET care urmeaza redirect-urile pastrand cookie-urile (cosul Shopify sta in cookie). */
async function browse(start: string) {
  const jar = new Map<string, Map<string, string>>();
  let url = new URL(start);
  for (let hop = 0; hop < 10; hop++) {
    const cookies = [...(jar.get(url.hostname) ?? [])].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": UA, Accept: "text/html,application/json;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9", ...(cookies ? { Cookie: cookies } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    for (const c of res.headers.getSetCookie()) {
      const m = /^([^=;]+)=([^;]*)/.exec(c);
      if (!m) continue;
      if (!jar.has(url.hostname)) jar.set(url.hostname, new Map());
      jar.get(url.hostname)!.set(m[1].trim(), m[2]);
    }
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return { status: res.status, url, body: await res.text() };
    await res.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("redirect-uri in bucla");
}

function describe(e: unknown) {
  const err = e as Error & { cause?: { code?: string } };
  if (err.name === "TimeoutError") return "nu răspunde (peste 12 secunde)";
  if (err.cause?.code === "ENOTFOUND") return "domeniul nu mai există în DNS";
  return `nu se poate deschide (${err.cause?.code ?? err.message})`;
}

function judge(page: { status: number; url: URL }): CheckResult | null {
  if (isBlocked(page.status)) return { status: "unknown", reason: `răspuns ${page.status}` };
  if (page.status === 402) return { status: "down", reason: "magazinul e suspendat de Shopify (plan neplătit, 402)" };
  if (page.status === 404) return { status: "down", reason: "pagina produsului nu există (404)" };
  if (page.status >= 400) return { status: "down", reason: `eroare ${page.status}` };
  if (/^\/password\/?$/.test(page.url.pathname)) return { status: "down", reason: "magazinul e închis cu parolă" };
  return null;
}

export async function checkStorefront(productLink: string): Promise<CheckResult> {
  try {
    return judge(await browse(productLink)) ?? { status: "ok" };
  } catch (e) {
    return { status: "down", reason: describe(e) };
  }
}

export async function checkCheckout(productLink: string): Promise<CheckResult> {
  const link = new URL(productLink);
  const handle = /\/products\/([^/?#]+)/.exec(link.pathname)?.[1];
  if (!handle) return { status: "unknown", reason: "linkul workspace-ului nu e o pagină de produs" };
  try {
    const product = await browse(`${link.origin}/products/${handle}.js`);
    const bad = judge(product);
    if (bad) return bad;
    let variants: Array<{ id: number; available: boolean }>;
    try {
      variants = (JSON.parse(product.body) as { variants: typeof variants }).variants;
    } catch {
      return { status: "unknown", reason: "produsul nu a putut fi citit" };
    }
    const variant = variants.find((v) => v.available);
    if (!variant) return { status: "down", reason: "produsul apare epuizat, nu se poate cumpăra" };

    const page = await browse(`${link.origin}/cart/${variant.id}:1`);
    const err = judge(page);
    if (err) return err.reason?.includes("404") ? { status: "down", reason: "checkout-ul dă 404" } : err;
    if (!page.url.pathname.includes("/checkout")) return { status: "down", reason: "coșul nu mai ajunge la checkout" };
    if (/(isn.t|not|can.t) (currently )?accept(ing)? payments/i.test(page.body)) return { status: "down", reason: "checkout-ul nu acceptă plăți" };
    return { status: "ok" };
  } catch (e) {
    return { status: "down", reason: describe(e) };
  }
}
