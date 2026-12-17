# JKOS Staff OS · Public Event Availability API

Stand: 15.12.2026. Staff OS owns the Ticket Tailor integration. JKOS Public consumes only an aggregated public status and never receives the Ticket Tailor API key or ticket data.

## Contract

`GET https://staff.jazzkeller.com/api/public/availability`

No parameters, cookies, or separate inter-project key required. Existing protected Staff API routes retain their authentication. The public route is read-only and intentionally contains only public event occurrence IDs, Berlin dates and coarse sales states. It excludes drafts, hidden, private, access-code-protected and cancelled events; unknown visibility fails closed. It includes all upcoming published/closed public occurrences returned by paginated Ticket Tailor, not just the next 28 days. An ongoing public occurrence stays eligible until its recorded end or midnight in Europe/Berlin, whichever comes first. If the end is missing, the date boundary applies. Public controls its own earlier Live cutoff.

Example (illustrative):

```json
{
  "updatedAt": "2026-12-15T12:00:00.000Z",
  "events": [
    {"eventId":"ev_9116877","date":"2026-12-16","status":"nearly-sold-out","demandLevel":9,"bookable":true},
    {"eventId":"ev_9466568","date":"2026-12-30","status":"sold-out","demandLevel":10,"bookable":false}
  ]
}
```

| status | Regular guest tier / provider state | demandLevel | bookable |
| --- | --- | --- | --- |
| available | 0–29, confirmed open | 0 | true |
| filling-up | 30–44, confirmed open | 5 | true |
| high-demand | 45–53, confirmed open | 8 | true |
| nearly-sold-out | >=54, confirmed open | 9 | true |
| sold-out | Explicit TT Sold Out / Fully booked OR proven exhaustion of every ticket type/shared group while sales would otherwise be open | 10 | false |
| sales-closed | provider status sales_closed / close_sales or unavailable=true with explicit closed label | null | false |
| unknown | missing/ambiguous booking state or missing/incomplete guest count | null | true/false/null |

Levels are deliberately discrete, not an invertible guest count or percentage. No demand badge for unknown (Public may render a neutral Currently unavailable when bookable=false). If booking state is known but counting fails, the bookable flag remains known. If availability flags are missing or contradictory, do not claim bookability. A provider tickets_available=false alone does not mean manually closed or Sold Out. Explicit Sold Out wins over closure; explicit Sales closed wins over inferred depletion. An old sold-out label alone does not prevent reopened sales. No count threshold ever implies sold-out. Explicit per-event threshold overrides can be configured in lib/staff/public-availability.ts; no actual capacity or ticket inventory is transmitted.

## Reuse and performance

- `lib/staff/tickets.ts` reuses existing Ticket Tailor pagination, valid issued tickets, Staff OS `packageSize`, and the same live Sold Out proof; no separate provider credentials or order/customer queries.
- Valid admissions only, add-ons and voided tickets excluded, ticket IDs deduplicated. Unknown package sizes never count as zero. Per-event failures return unknown; failure of the event listing rejects the snapshot.
- The paginated start_at_gte query looks back 25 hours to cover the longest Berlin day and filters out previous dates locally; purchase reads limited to four events concurrently, 22-second upstream budget. Booked guest reads are skipped for events not confirmed bookable.
- Existing one-minute Staff feed and historical caches unchanged. Public and the Staff ticket list/Showtime use the same live proof; historical sold-out metrics still require the explicit provider label. Public cache only stores reduced response (Next Data Cache, revalidate 120s; per-instance in-flight coalescing, CDN max 60s). Pull-based refresh on demand, not cron. Snapshot freshness measured from upstream read start. Responses older than four minutes are rejected; CDN TTL shortened near cutoff. Under normal traffic, Public should revalidate at most every 60s, targeting end-to-end delay within five minutes. Not a hard SLA during provider outage or idle traffic.
- Staff API key already configured in Staff Vercel as `TICKET_TAILOR_API_KEY`; Public optionally sets `STAFF_AVAILABILITY_URL=https://staff.jazzkeller.com/api/public/availability`. No new secret required: output contains only intentionally publishable data, no exact counts, guests, emails, order IDs, revenue, allotments, keys or staff data. Do not copy the TT key to Public. Server-side fetch recommended; no direct browser CORS contract.
- On missing key, failed event listing or expired snapshot: HTTP 503, Cache-Control no-store, Retry-After 60, JSON `{"updatedAt":null,"events":[],"error":"availability-unavailable"}`. Individual event failures use unknown. Public must treat missing IDs/unknown or expired timestamps (>5 min) as unknown, never as available or sold out. Fall back to the existing booking link and render no dynamic badge. A known bookable=false should not appear as available; avoid automatic Club Pick from unknown.

## Linking from JKOS Public

Use the Ticket Tailor occurrence ID `ev_…`, not series ID `es_…`, not the date alone. Multiple events may share a day. Match exact IDs; optionally check date as a sanity guard, never guess based on a title or a date. Keep the existing editorial event data and ticket URL as-is. On success merge availability into the server-side event model. Do not overwrite or persist old status snapshots. Champagne Sold Out badge and Club Pick are separate Public UI changes, not implemented in Staff OS.

## Verification

Automated tests: demand boundaries, boolean/string provider flags, reopened sales, hidden/private/access-code exclusion, Berlin dates, all future dates, pagination, duplicate/void/add-on filtering, unknown packages, per-event failure, missing/invalid snapshot age, and privacy allowlist. Checked real occurrence metadata and valid issued tickets on 15.12.2026 (before deployment): ev_9116877 nearly-sold-out; ev_9440353 high-demand; ev_9440349 filling-up; ev_9517103 initially unknown/not bookable (superseded by the automatic stock proof below); ev_9466568 explicitly sold-out. They are point-in-time checks and can change. No Ticket Tailor data is mutated.

See `tests/staff-public-availability.test.mjs`, `app/api/public/availability/route.ts`, `lib/staff/public-availability.ts`.

## 15.12.2026 · Automatic Sold-Out proof (v2, no API schema change)

Live Ticket Tailor evidence for NYJB on 17.12.2026, `ev_9517103`: 57 guests from 27 valid issued admission packages; Club 18/18, Premium 8/8, VIP 1/1. Ticket Tailor reported published, unavailable=false, tickets_available=false, no explicit sold-out label, and zero holds/baskets. Some individual 3/4-person products and VIP variants had theoretical remaining quantities, but all their shared pools were already exhausted. Package levels are not venue guest capacities. No inventory or sale status was edited.

The new shared proof requires:

- Published, public, unavailable=false, tickets_available=false, no ambiguous status label; valid currently open event and type sale windows.
- Complete ordinary GA type quantity_total, quantity_issued, quantity, held/basket fields and consistent event total_issued_tickets; no active holds/baskets.
- Consistent ticket group membership both directions, no bundles, and all types permanently exhausted either by a positive individual allotment fully issued or a positive shared group limit met/exceeded by issued packages. Zero allocation alone is not evidence of sales.
- Incomplete/contradictory/unsupported inventory (including reserved seating, bundle or global-cap-only cases), future/closed sale window, access restrictions, or temporary reservations remain unknown, bookable=false. Explicit sales closed remains sales-closed. No guest threshold implies sold-out.
- On TT-confirmed reopening, the public demand tier and Staff sold-out badge return to the normal rules on refresh. No extra TT requests; proof uses existing event response. Staff live Showtime and ticket list share the helper, with history remaining explicit-only (no retrospective relabeling).

Result for the observed snapshot: `{"eventId":"ev_9517103","date":"2026-12-17","status":"sold-out","demandLevel":10,"bookable":false}`. The route/cache key is v2 to avoid serving an old v1 inference; 120s data/60s CDN freshness and all privacy rules remain intact. Public needs no redeployment for this contract-compatible update. A neutral Currently unavailable label for residual unknown/not-bookable is a separate Public UI task.

Regression tests include the three exhausted shared groups despite nonzero individual stocks, standalone allotment depletion, reopening, holds/baskets, timing, incomplete/mismatched metadata, private events, bundle/unsupported inventory and shared Public/Staff feed + Showtime.
