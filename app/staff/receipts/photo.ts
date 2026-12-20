import { maxPhotoBytes } from '@/lib/staff/receipt-limits';

async function decode(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// Re-encode on the phone to normalize orientation, strip GPS and bound the request.
export async function preparePhoto(file: File) {
  let img: HTMLImageElement;
  try { img = await decode(file); }
  catch {
    if (!/\.(heif|heic)$/i.test(file.name) && !/^image\/hei[cf]/i.test(file.type)) throw new Error();
    const {heicTo} = await import('heic-to');
    img = await decode(await heicTo({blob:file,type:'image/jpeg',quality:0.94}));
  }
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) throw new Error();
  const canvas = document.createElement('canvas');
  try {
    const ctx = canvas.getContext('2d',{alpha:false});
    if (!ctx) throw new Error();
    for (const edge of [2880,2304,1920]) {
      const ratio = Math.min(1,edge/Math.max(w,h));
      canvas.width = Math.max(1,Math.round(w*ratio));
      canvas.height = Math.max(1,Math.round(h*ratio));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const photo = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
      if (photo && photo.size > 0 && photo.size <= maxPhotoBytes) return photo;
    }
    throw new Error();
  } finally { canvas.width = canvas.height = 0; }
}
