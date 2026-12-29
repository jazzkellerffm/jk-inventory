import { unstable_cache } from "next/cache";
import { readCombinedCocktails } from "@/lib/staff/combined-cocktails";
import { publicCocktails } from "@/lib/staff/public-cocktail";
import { serviceDate } from "@/lib/staff/service-day";

export const maxDuration = 300;

async function readMonth(month: string) {
  const merchant = process.env.SUMUP_MERCHANT_CODE?.trim();
  const key = process.env.SUMUP_API_KEY?.trim();
  if (!merchant || !key) return null;
  try {
    const feed = await readCombinedCocktails(merchant, key, "month");
    return publicCocktails(feed, month);
  } catch {
    // Cache misses too, so a provider outage cannot trigger a scan per guest.
    return null;
  }
}

// Never cache the ranking or accept a guest-supplied time range or cache key.
let pending: { month: string; result: ReturnType<typeof readMonth> } | undefined;
const readCached = unstable_cache(async (month: string) => {
  if (pending?.month === month) return pending.result;
  const result = readMonth(month).finally(() => {
    if (pending?.month === month) pending = undefined;
  });
  pending = { month, result };
  return result;
}, ["public-cocktail-favourites-v3"], { revalidate: 4 * 60 * 60 });

export async function GET(request: Request) {
  const month = serviceDate(Date.now()).slice(0, 7);
  const favourites = await readCached(month);
  if (!favourites || favourites.month !== serviceDate(Date.now()).slice(0, 7)) {
    return new Response(null, { status: 204 });
  }
  // Both surfaces share a single monthly read. Existing guests get three names by default.
  const limit = new URL(request.url).searchParams.get("limit") === "5" ? 5 : 3;
  return Response.json({ month, names: favourites.names.slice(0, limit) }, {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Vercel-CDN-Cache-Control": "public, s-maxage=600",
    },
  });
}
