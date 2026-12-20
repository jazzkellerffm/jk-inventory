// Leave space for base64 expansion in the single Make webhook request.
export const maxReceiptBytes = 3_500_000;
export const maxPhotoBytes = maxReceiptBytes - 16_000;
