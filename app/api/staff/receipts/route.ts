import { hasSession } from '@/lib/staff/session';
import { storeReceipt } from '@/lib/staff/receipts';
import { maxReceiptBytes } from '@/lib/staff/receipt-limits';

export const runtime = 'nodejs';
export const maxDuration = 50;
function result(status: number) {
  return new Response(null,{status,headers:{'Cache-Control':'private, no-store', Vary:'Cookie'}});
}

export async function POST(request: Request) {
  if (!(await hasSession())) return result(401);
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      request.headers.get('x-jk-receipt') !== '1') return result(403);
  const mime = request.headers.get('content-type');
  if (mime !== 'image/jpeg' && mime !== 'application/pdf') return result(415);
  const hook = process.env.STAFF_RECEIPTS_WEBHOOK?.trim();
  if (!hook) return result(503);
  if (Number(request.headers.get('content-length')) > maxReceiptBytes) return result(413);
  const reader = request.body?.getReader();
  if (!reader) return result(400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxReceiptBytes) { await reader.cancel(); return result(413); }
      chunks.push(value);
    }
  } catch { return result(400); }
  const state = await storeReceipt(Buffer.concat(chunks,size),mime,hook);
  return result({stored:204,invalid:422,large:413,unconfirmed:502}[state]);
}
