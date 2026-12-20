import 'server-only';
import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { maxPhotoBytes, maxReceiptBytes } from './receipt-limits';

type Result = 'stored' | 'invalid' | 'large' | 'unconfirmed';

async function toPdf(bytes: Buffer, mime: string) {
  if (mime === 'application/pdf') {
    if (!bytes.subarray(0,5).equals(Buffer.from('%PDF-')) || !bytes.subarray(-1024).includes('%%EOF')) return;
    const pdf = await PDFDocument.load(bytes, {updateMetadata:false, throwOnInvalidObject:true});
    if (pdf.getPageCount() < 1) return;
    // Preserve the original PDF, including any embedded e-invoice.
    return bytes;
  }
  if (mime !== 'image/jpeg' || bytes[0] !== 255 || bytes[1] !== 216 ||
      bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return;
  // No clock-dependent metadata: a retry of the same photo uses the same filename.
  const pdf = await PDFDocument.create({updateMetadata:false});
  const image = await pdf.embedJpg(Uint8Array.from(bytes));
  if (!image.width || !image.height || image.width * image.height > 16_000_000) return;
  const scale = Math.min(1, 595 / image.width, 1684 / image.height);
  const width = image.width * scale, height = image.height * scale;
  pdf.addPage([width,height]).drawImage(image,{x:0,y:0,width,height});
  return Buffer.from(await pdf.save());
}

export async function storeReceipt(bytes: Buffer, mime: string, hook: string, send = fetch): Promise<Result> {
  if (bytes.length > (mime === 'image/jpeg' ? maxPhotoBytes : maxReceiptBytes)) return 'large';
  let pdf;
  try { pdf = await toPdf(bytes,mime); } catch { return 'invalid'; }
  if (!pdf) return 'invalid';
  if (pdf.length > maxReceiptBytes) return 'large';
  const receiptId = createHash('sha256').update(pdf).digest('hex');
  try {
    const target = new URL(hook);
    if (target.origin !== 'https://hook.eu1.make.com') return 'unconfirmed';
    const response = await send(target, {
      method:'POST', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(35_000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({receiptId,bytes:pdf.length,pdf:pdf.toString('base64')})
    });
    if (!response.ok) return 'unconfirmed';
    const ack = await response.json();
    return ack?.stored === true && ack.receiptId === receiptId && ack.bytes === pdf.length
      ? 'stored' : 'unconfirmed';
  } catch {
    // A generic webhook acknowledgement is not a storage confirmation.
    return 'unconfirmed';
  }
}
