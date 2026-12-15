import { unstable_cache } from "next/cache";
import { readPublicAvailability } from "@/lib/staff/tickets";
import { publicCacheSeconds, type PublicAvailability } from "@/lib/staff/public-availability";

export const maxDuration = 30;

// Only the sanitized snapshot is persisted. Never cache raw orders or ticket records here.
// Cache key is independent of request parameters; in-flight work is coalesced per instance.
let pending: Promise<PublicAvailability> | undefined;
const readCached = unstable_cache(async () => {
  const key = process.env.TICKET_TAILOR_API_KEY;
  if (!key) throw new Error("Availability unavailable");
  if (!pending) {
    pending = readPublicAvailability(key).finally(() => { pending = undefined; });
  }
  return pending;
}, ["public-event-availability-v2"], { revalidate: 120 });

function unavailable() {
  return Response.json({ updatedAt: null, events: [], error: "availability-unavailable" }, {
    status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" },
  });
}

export async function GET() {
  if (!process.env.TICKET_TAILOR_API_KEY) return unavailable();
  try {
    const snapshot = await readCached();
    // Data Cache can serve last-known results during revalidation; never serve stale badges forever.
    const ttl = publicCacheSeconds(snapshot.updatedAt, Date.now());
    if (ttl === null) return unavailable();
    return Response.json(snapshot, {
      headers: {
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Vercel-CDN-Cache-Control": `public, s-maxage=${ttl}`,
      },
    });
  } catch { return unavailable(); }
}
