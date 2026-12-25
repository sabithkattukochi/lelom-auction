import QRCode from 'qrcode';

let cachedDataUrlPromise = null;
let cachedImagePromise = null;

export function getLelomHomeUrl() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/`;
  }
  return 'https://lelom-auction.vercel.app/';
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
