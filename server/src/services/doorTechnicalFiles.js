export function detectDoorAttachment(kind, bytes) {
  if (!Buffer.isBuffer(bytes)) return null;
  if (kind === 'technical_sheet' && bytes.subarray(0, 5).toString() === '%PDF-') {
    return { mime: 'application/pdf', extension: '.pdf' };
  }
  if (kind !== 'photo') return null;
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', extension: '.jpg' };
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return { mime: 'image/png', extension: '.png' };
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') {
    return { mime: 'image/webp', extension: '.webp' };
  }
  return null;
}

export function nextDoorAttachmentSlot(kind, occupied) {
  const max = kind === 'technical_sheet' ? 1 : kind === 'photo' ? 2 : 0;
  return Array.from({ length: max }, (_, index) => index + 1)
    .find((slot) => !occupied.some((item) => Number(item.slot) === slot)) || null;
}
