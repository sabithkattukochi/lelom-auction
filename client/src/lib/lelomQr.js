import QRCode from 'qrcode';

let cachedDataUrlPromise = null;
let cachedImagePromise = null;

export function getLelomHomeUrl() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/`;
  }
  return 'https://lelom-complete-auction.vercel.app/';
}

export function getLelomHomeQrDataUrl() {
  if (!cachedDataUrlPromise) {
    cachedDataUrlPromise = QRCode.toDataURL(getLelomHomeUrl(), {
      width: 180,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b0d12', light: '#ffffff' },
    }).catch(() => '');
  }
  return cachedDataUrlPromise;
}

export function loadLelomHomeQrImage() {
  if (!cachedImagePromise) {
    cachedImagePromise = getLelomHomeQrDataUrl().then(
      (dataUrl) =>
        new Promise((resolve) => {
          if (!dataUrl || typeof Image === 'undefined') return resolve(null);
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        })
    );
  }
  return cachedImagePromise;
}

export function pickFeaturedSponsor(tournament) {
  const sponsors = Array.isArray(tournament?.sponsors) ? tournament.sponsors : [];
  if (sponsors.length === 0) return null;
  const featured = sponsors.find((sp) => {
    const t = String(sp?.tier || '').toUpperCase();
    return t.includes('TITLE') || t.includes('MAIN') || t.includes('PRESENT') || t.includes('POWER') || t.includes('GOLD');
  });
  return featured || sponsors[0] || null;
}

export function imageToJpegDataUrl(img, maxDim = 96) {
  if (!img || typeof document === 'undefined') return '';
  try {
    const c = document.createElement('canvas');
    const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    c.width = Math.max(1, Math.round((img.width || maxDim) * ratio));
    c.height = Math.max(1, Math.round((img.height || maxDim) * ratio));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  } catch {
    return '';
  }
}
