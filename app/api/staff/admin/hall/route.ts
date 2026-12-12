import { hasAdminSession } from '@/lib/staff/admin/session';
import { readHallSales } from '@/lib/staff/admin/hall-sales';
import { berlinDay } from '@/lib/staff/admin/finance';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
  try {
    if (!await hasAdminSession()) return Response.json({}, { status: 401, headers });
    const month = new URL(request.url).searchParams.get('month') ?? '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < '2026-06' || month > berlinDay(Date.now()).slice(0,7))
      return Response.json({}, { status: 400, headers });
    const sales = await readHallSales(month);
    if (!await hasAdminSession()) return Response.json({}, { status: 401, headers });
    return Response.json({ month, sales }, { headers });
  } catch {
    return Response.json({ error: 'Belege nicht verfügbar' }, { status: 503, headers });
  }
}
