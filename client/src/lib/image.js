const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const MAX_RAW_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB original file ceiling
export const MAX_DATA_URL_CHARS = 480_000; // ~350 KB base64 payload ceiling for fast auction loading

export function validateImageFile(file) {
  if (!file) return { ok: false, error: 'Please select an image file.' };
  const type = String(file.type || '').toLowerCase();
  if (type && !ALLOWED_IMAGE_TYPES.has(type)) {
    return {
      ok: false,
      error: 'Unsupported file type. Please choose a JPG, PNG, WEBP, or GIF image.',
    };
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Image is too large (${mb} MB). Maximum allowed upload size is 12 MB.`,
    };
  }
  return { ok: true };
}

export function compressImageFile(file, maxDim = 680, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const check = validateImageFile(file);
    if (!check.ok) return reject(new Error(check.error));

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file. Please try another photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('This file could not be decoded as an image. Please upload a valid JPG, PNG, or WEBP photo.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxDim) * scale));
        const h = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        let q = quality;
        let out = canvas.toDataURL('image/jpeg', q);
        while (out.length > MAX_DATA_URL_CHARS && q > 0.42) {
          q = Number((q - 0.1).toFixed(2));
          out = canvas.toDataURL('image/jpeg', q);
        }
        if (out.length > MAX_DATA_URL_CHARS * 1.4) {
          return reject(
            new Error('Compressed image is still too large. Please crop tighter or choose a smaller photo.')
          );
        }
        resolve(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function generateUpiQrSvg(upiId, payeeName, amount) {
  const seedStr = `${upiId}|${payeeName}|${amount}`;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const size = 21;
  const cells = [];
  const inFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (inFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        const on =
          lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
        if (on) cells.push(`<rect x="${c * 10 + 15}" y="${r * 10 + 15}" width="9" height="9" fill="#0f172a"/>`);
      } else {
        hash ^= r * 31 + c * 17;
        hash = Math.imul(hash, 16777619);
        if ((hash >>> 0) % 2 === 0) {
          cells.push(`<rect x="${c * 10 + 15}" y="${r * 10 + 15}" width="9" height="9" fill="#0f172a"/>`);
        }
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" rx="14" fill="#ffffff"/>${cells.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
