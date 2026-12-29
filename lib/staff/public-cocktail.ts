import { serviceDate } from "./service-day";
import type { BestsellerFeed } from "./types";

export function publicCocktail(feed: BestsellerFeed, month: string) {
  const cutoff = Date.parse(feed.asOf);
  if (!Number.isFinite(cutoff) || serviceDate(cutoff).slice(0, 7) !== month) return null;
  if (feed.incomplete !== 0 || !feed.totalQuantity) return null;

  // The combined ranking already breaks ties by catalogue name and then by ID.
  const first = feed.products[0];
  if (!first?.id || !Number.isSafeInteger(first.quantity) || first.quantity < 1) return null;
  const name = first.name.trim();
  if (!name || name.length > 64 || /[<>\r\n]/.test(name)) return null;
  return { month, name };
}
