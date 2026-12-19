/** Etichete comune client + server pentru produse. */
export const PRODUCT_STATUS_LABEL: Record<string, string> = {
  active: "Active",
  testing: "Testing",
  winner: "Winner",
  paused: "Paused",
  archived: "Archived",
};

export const PRODUCT_STATUS_TONE: Record<string, "neutral" | "volt" | "violet" | "danger" | "warn" | "ok"> = {
  active: "ok",
  testing: "violet",
  winner: "volt",
  paused: "warn",
  archived: "neutral",
};

export function formatPrice(price: number | null | undefined, currency = "EUR") {
  if (price == null) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(price);
  } catch {
    return `${price} ${currency}`;
  }
}

export function splitList(s: string, sep: RegExp = /[,\n]/) {
  return s.split(sep).map((x) => x.trim()).filter(Boolean);
}
