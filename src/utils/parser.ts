import type { ProductCard } from "./types";

export function normalizePrice(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

export function normalizeRating(raw: string | null): number | null {
  if (!raw) return null;
  const num = parseFloat(raw.replace(/[^0-9.]/g, ""));
  if (isNaN(num) || num < 1 || num > 5) return null;
  return num;
}

export function cleanTitle(raw: string | null): string | null {
  if (!raw) return null;
  return raw.replace(/\s+/g, " ").trim() || null;
}

export function deduplicateCards(cards: ProductCard[]): ProductCard[] {
  const seen = new Set<string>();
  return cards.filter((card) => {
    const key = normalizeUrl(card.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
}
