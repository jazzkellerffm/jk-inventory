import { detectPaper, rectify, type Paper } from './scan';
import { maxPhotoBytes } from '@/lib/staff/receipt-limits';

async function decode(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type Photo = { original: Blob; scan?: Blob };

export function findPaper(source: HTMLVideoElement | HTMLCanvasElement, canvas: HTMLCanvasElement) {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (Math.min(w, h) < 200) return;
  const ratio = 400 / Math.max(w, h);
  const width = Math.round(w * ratio),
    height = Math.round(h * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, width, height);
  return detectPaper(ctx.getImageData(0, 0, width, height));
}

async function encode(canvas: HTMLCanvasElement, quality = 0.9) {
  const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (photo && photo.size > 0 && photo.size <= maxPhotoBytes) return photo;
}

async function correct(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, outline?: Paper) {
  const paper = outline ?? findPaper(canvas, document.createElement('canvas'));
  if (!paper) return;
  const result = rectify(ctx.getImageData(0, 0, canvas.width, canvas.height), paper);
  if (!result) return;
  canvas.width = result.width;
  canvas.height = result.height;
  ctx.putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
  return (await encode(canvas)) ?? encode(canvas, 0.78);
}

// Only the selected, re-encoded image is uploaded after review.
export async function preparePhoto(file: File | HTMLCanvasElement, outline?: Paper): Promise<Photo> {
  let img: HTMLImageElement | HTMLCanvasElement;
  if (file instanceof HTMLCanvasElement) img = file;
  else {
    try {
      img = await decode(file);
    } catch {
      if (!/\.(heif|heic)$/i.test(file.name) && !/^image\/hei[cf]/i.test(file.type)) throw new Error();
      const { heicTo } = await import('heic-to');
      img = await decode(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.94 }));
    }
  }
  const w = img.width,
    h = img.height;
  if (!w || !h) throw new Error();
  const canvas = document.createElement('canvas');
  try {
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error();
    for (const edge of [2880, 2304, 1920]) {
      const ratio = Math.min(1, edge / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const original = await encode(canvas);
      if (!original) continue;
      try {
        return { original, scan: await correct(canvas, ctx, outline) };
      } catch {
        return { original };
      }
    }
    throw new Error();
  } finally {
    canvas.width = canvas.height = 0;
    if (img instanceof HTMLCanvasElement) img.width = img.height = 0;
  }
}
