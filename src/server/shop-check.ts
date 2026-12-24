/**
 * Verifica din afara, ca un client, daca un magazin Shopify merge: pagina produsului si checkout-ul.
 * Se opreste la cosul gata de checkout: fara date de client, fara plata.
 */
export type CheckResult = { status: "ok" | "down" | "unknown"; reason?: string };

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const TIMEOUT_MS = 12_000;

/** Raspunsuri care spun ca am fost limitati ca robot, nu ca magazinul e cazut. */
const isBlocked = (status: number) => [401, 403, 429, 430].includes(status);

async function openPage(link: string) {
  const res = await fetch(link, {
    headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await res.body?.cancel();
  return { status: res.status, url: new URL(res.url || link) };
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
    return judge(await openPage(productLink)) ?? { status: "ok" };
  } catch (e) {
    return { status: "down", reason: describe(e) };
  }
}

/** Clientii sunt din SUA; un produs poate fi disponibil in Romania si totusi de necumparat acolo. */
const COUNTRY = "US";
const STOREFRONT_VERSION = "2026-10";

/** API-ul public Shopify pentru cumparatori (fara token). Pagina de checkout refuza serverele (403), API-ul nu. */
async function storefront<T>(origin: string, query: string, variables: Record<string, unknown>): Promise<{ data: T } | { result: CheckResult }> {
  const res = await fetch(`${origin}/api/${STOREFRONT_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status >= 500) return { result: { status: "down", reason: `eroare ${res.status}` } };
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: Array<{ message: string }> } | null;
  if (!res.ok || !body?.data || body.errors?.length) return { result: { status: "unknown", reason: body?.errors?.[0]?.message ?? `răspuns ${res.status}` } };
  return { data: body.data };
}

type ProductData = {
  shop: { paymentSettings: { acceptedCardBrands: string[]; supportedDigitalWallets: string[] } };
  product: { variants: { nodes: Array<{ id: string; availableForSale: boolean }> } } | null;
};
type CartData = { cartCreate: { cart: { checkoutUrl: string; totalQuantity: number } | null; userErrors: Array<{ message: string }>; warnings: Array<{ message: string }> } };

/** Produsul se poate cumpara din SUA, magazinul are plati active si un cos nou primeste link de checkout. */
export async function checkCheckout(productLink: string): Promise<CheckResult> {
  const link = new URL(productLink);
  const handle = /\/products\/([^/?#]+)/.exec(link.pathname)?.[1];
  if (!handle) return { status: "unknown", reason: "linkul workspace-ului nu e o pagină de produs" };
  try {
    const p = await storefront<ProductData>(
      link.origin,
      `query($handle: String!) @inContext(country: ${COUNTRY}) {
        shop { paymentSettings { acceptedCardBrands supportedDigitalWallets } }
        product(handle: $handle) { variants(first: 100) { nodes { id availableForSale } } }
      }`,
      { handle: decodeURIComponent(handle) },
    );
    if ("result" in p) return p.result;
    if (!p.data.product) return { status: "down", reason: "produsul nu mai e publicat în magazin" };
    const variant = p.data.product.variants.nodes.find((v) => v.availableForSale);
    if (!variant) return { status: "down", reason: "produsul nu se poate cumpăra din SUA (stoc sau livrare)" };
    const pay = p.data.shop.paymentSettings;
    if (!pay.acceptedCardBrands.length && !pay.supportedDigitalWallets.length) return { status: "down", reason: "magazinul nu mai acceptă plăți cu cardul" };

    const c = await storefront<CartData>(
      link.origin,
      `mutation($id: ID!) @inContext(country: ${COUNTRY}) {
        cartCreate(input: { lines: [{ merchandiseId: $id, quantity: 1 }], buyerIdentity: { countryCode: ${COUNTRY} } }) {
          cart { checkoutUrl totalQuantity } userErrors { message } warnings { message }
        }
      }`,
      { id: variant.id },
    );
    if ("result" in c) return c.result;
    const { cart, userErrors, warnings } = c.data.cartCreate;
    if (!cart?.checkoutUrl || cart.totalQuantity < 1) {
      return { status: "down", reason: `produsul nu intră în coș (${(userErrors[0] ?? warnings[0])?.message ?? "fără explicație"})` };
    }
    return { status: "ok" };
  } catch (e) {
    return { status: "down", reason: describe(e) };
  }
}
