import { serviceDate } from "./service-day";
import type { BestsellerFeed } from "./types";

export function publicCocktails(feed: BestsellerFeed, month: string) {
  const cutoff = Date.parse(feed.asOf);
  if (!Number.isFinite(cutoff) || serviceDate(cutoff).slice(0, 7) !== month) return null;
  if (feed.incomplete !== 0 || !feed.totalQuantity) return null;

  // The combined ranking already breaks ties by catalogue name and then by ID.
  const names: string[] = [];
  for (const product of feed.products.slice(0, 5)) {
    if (!product.id || !Number.isSafeInteger(product.quantity) || product.quantity < 1) return null;
    const name = product.name.trim();
    if (!name || name.length > 64 || /[<>\r\n]/.test(name)) return null;
    names.push(name);
  }
  return names.length ? { month, names } : null;
}
