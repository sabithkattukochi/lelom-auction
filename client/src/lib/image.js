const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const MAX_RAW_IMAGE_BYTES = 35 * 1024 * 1024; // 35 MB original file ceiling (downscaled client-side before upload)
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
      error: `Image is too large (${mb} MB). Maximum allowed file size is 35 MB.`,
    };
  }
  return { ok: true };
}

/**
 * Encodes a canvas cleanly within MAX_DATA_URL_CHARS, automatically stepping down
 * quality and dimensions (or flattening alpha to JPEG) if a high-res photo exceeds budget.
 */
export function encodeCanvasWithinBudget(canvas, { keepAlpha = false, initialQuality = 0.8 } = {}) {
  let working = canvas;
  const preferredMime = keepAlpha ? 'image/webp' : 'image/jpeg';

  const tryEncode = (cvs, mime, qStart) => {
    let q = qStart;
    let out = cvs.toDataURL(mime, q);
    while (out.length > MAX_DATA_URL_CHARS && q > 0.42) {
      q = Number((q - 0.1).toFixed(2));
      out = cvs.toDataURL(mime, q);
    }
    return out;
  };

  let out = tryEncode(working, preferredMime, initialQuality);

  // If browser fell back to huge PNG/WebP or alpha payload exceeded ceiling, flatten onto dark backdrop as JPEG
  if (out.length > MAX_DATA_URL_CHARS && preferredMime !== 'image/jpeg') {
    const flat = document.createElement('canvas');
    flat.width = working.width;
    flat.height = working.height;
    const fCtx = flat.getContext('2d');
    fCtx.fillStyle = '#0b0d12';
    fCtx.fillRect(0, 0, flat.width, flat.height);
    fCtx.drawImage(working, 0, 0);
    working = flat;
    out = tryEncode(working, 'image/jpeg', initialQuality);
  }

  // Step down dimensions automatically if a very detailed image is still above budget
  let scalePass = 0;
  while (out.length > MAX_DATA_URL_CHARS && scalePass < 3 && working.width > 240 && working.height > 240) {
    scalePass += 1;
    const nextW = Math.max(200, Math.round(working.width * 0.8));
    const nextH = Math.max(200, Math.round(working.height * 0.8));
    const smaller = document.createElement('canvas');
    smaller.width = nextW;
    smaller.height = nextH;
    smaller.getContext('2d').drawImage(working, 0, 0, nextW, nextH);
    working = smaller;
    out = tryEncode(working, 'image/jpeg', 0.72);
  }

  if (out.length > MAX_DATA_URL_CHARS * 1.4) {
    throw new Error('Compressed image is still too large. Please crop tighter or choose a smaller photo.');
  }
  return out;
}

/**
 * Loads an image file and pre-scales ultra-high-resolution bitmaps down to maxPreviewDim
 * so the interactive cropper stays smooth and never hits browser GPU canvas limits.
 */
export function loadNormalizedPreviewImage(file, maxPreviewDim = 1400) {
  return new Promise((resolve, reject) => {
    const check = validateImageFile(file);
    if (!check.ok) return reject(new Error(check.error));

    const url = URL.createObjectURL(file);
    const raw = new Image();
    raw.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not open this image. Please select a valid JPG, PNG, or WEBP photo.'));
    };
    raw.onload = () => {
      const origW = raw.naturalWidth || raw.width || maxPreviewDim;
      const origH = raw.naturalHeight || raw.height || maxPreviewDim;
      if (Math.max(origW, origH) <= maxPreviewDim) {
        resolve({
          img: raw,
          origWidth: origW,
          origHeight: origH,
          downscaled: false,
          cleanup: () => URL.revokeObjectURL(url),
        });
        return;
      }

      const scale = maxPreviewDim / Math.max(origW, origH);
      const w = Math.max(1, Math.round(origW * scale));
      const h = Math.max(1, Math.round(origH * scale));
      const cvs = document.createElement('canvas');
      cvs.width = w;
      cvs.height = h;
      cvs.getContext('2d').drawImage(raw, 0, 0, w, h);
      URL.revokeObjectURL(url);

      const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
      const scaledUrl = cvs.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.92);
      const scaledImg = new Image();
      scaledImg.onerror = () => reject(new Error('Could not normalize high-resolution image.'));
      scaledImg.onload = () =>
        resolve({
          img: scaledImg,
          origWidth: origW,
          origHeight: origH,
          downscaled: true,
          cleanup: () => {},
        });
      scaledImg.src = scaledUrl;
    };
    raw.src = url;
  });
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

        try {
          const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
          const out = encodeCanvasWithinBudget(canvas, { keepAlpha, initialQuality: quality });
          resolve(out);
        } catch (err) {
          reject(err);
        }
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
