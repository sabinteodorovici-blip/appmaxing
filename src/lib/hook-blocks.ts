import { OUT_W } from "./crop";

/** Separatorul de blocuri intr-un hook: "Babe, stop buying weird stuff 🙄 || Me: 😂" = doua texte separate. */
export const BLOCK_SEP = /\s*\|\|\s*/;

/** Marginea din stanga a blocurilor aliniate la stanga (ca la competitori: putin mai la stanga decat hook-ul). */
export const LEFT_X = Math.round(OUT_W * 0.075);

/** Distanta dintre hook si blocul de reactie de sub el (fractie din inaltime). */
export const BLOCK_GAP = 0.1;

export function splitBlocks(text: string) {
  return text.split(BLOCK_SEP).map((t) => t.trim()).filter(Boolean);
}
