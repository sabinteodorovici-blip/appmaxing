import crypto from "node:crypto";

/**
 * Token-urile Meta se tin criptate (AES-256-GCM) in baza de date, cu cheia din APPMAXING_SECRET.
 * scripts/setup-mac.sh o genereaza in .env.local. Pe server o pui in variabilele de mediu.
 * Atentie: daca schimbi cheia, token-urile salvate nu mai pot fi citite si reconectezi conturile.
 */
let cachedKey: Buffer | null = null;
let cachedFor: string | null = null;

function key(): Buffer {
  const secret = process.env.APPMAXING_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("Lipseste APPMAXING_SECRET (minim 16 caractere) in .env.local. Ruleaza: echo \"APPMAXING_SECRET=$(openssl rand -hex 32)\" >> .env.local");
  }
  if (cachedKey && cachedFor === secret) return cachedKey;
  cachedKey = crypto.createHash("sha256").update(secret).digest();
  cachedFor = secret;
  return cachedKey;
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decrypt(enc: string): string {
  const [v, iv, tag, ct] = enc.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Token criptat invalid");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  try {
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    throw new Error("Token-ul nu poate fi decriptat (s-a schimbat APPMAXING_SECRET). Reconecteaza contul.");
  }
}

/** Pentru afisare in UI: primele si ultimele caractere. */
export function maskToken(t: string) {
  return t.length <= 12 ? "***" : `${t.slice(0, 6)}...${t.slice(-4)}`;
}
