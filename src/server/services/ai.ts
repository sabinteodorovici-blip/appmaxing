/**
 * "Let AI Suggest": alternative noi in acelasi stil pentru hook-uri (text pe video) si descrieri de postare.
 * Foloseste Claude prin ANTHROPIC_API_KEY (setat in Vercel / .env.local).
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const suggestInput = z.object({
  kind: z.enum(["hook", "description"]),
  examples: z.array(z.string().max(2200)).max(60).default([]),
  product: z.string().max(300).optional(),
  count: z.number().int().min(1).max(20).default(8),
});

const RULES = {
  hook: [
    "You write short on-screen hooks for viral short-form product videos (Facebook/Instagram Reels).",
    "Each hook: one line, max ~8 words, English, curiosity or emotion or humor, ends with 1-2 fitting emoji.",
    "Formats that work: POV: ..., Best $X I've ever spent, DON'T show this to ..., ___ NEED this, My husband ordered this ...",
  ],
  description: [
    "You write post descriptions (captions) for viral short-form product videos on Facebook/Instagram.",
    "Each description: a short punchy first line with emoji, then the CTA lines.",
    'Keep the variables {{keyword}} and {{link}} exactly as written: use a line like Comment "{{keyword}}" to get yours discounted 👇 and a line Click here to get yours 👉 {{link}}.',
    "English only, no hashtags (they are added separately).",
  ],
};

export async function suggest(raw: z.input<typeof suggestInput>) {
  const input = suggestInput.parse(raw);
  if (!process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error("AI suggestions need ANTHROPIC_API_KEY on the server."), { status: 400 });
  const client = new Anthropic();
  const examples = input.examples.filter((t) => t.trim()).slice(0, 40);
  const prompt = [
    ...RULES[input.kind],
    input.product ? `Product: ${input.product}` : "",
    examples.length
      ? `Here are the ones we already use (match their style and tone, but every new one must be different from all of them):\n${examples.map((e) => `- ${e.replace(/\n/g, " / ")}`).join("\n")}`
      : "",
    `Write ${input.count} new ones.`,
  ].filter(Boolean).join("\n\n");

  const res = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { items: { type: "array", items: { type: "string" } } },
          required: ["items"],
          additionalProperties: false,
        },
      },
    },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("The AI declined this request.");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const items = z.object({ items: z.array(z.string()) }).parse(JSON.parse(text)).items;
  const seen = new Set(examples.map((e) => e.trim().toLowerCase()));
  return items.map((s) => s.trim()).filter((s) => s && !seen.has(s.toLowerCase())).slice(0, input.count);
}
