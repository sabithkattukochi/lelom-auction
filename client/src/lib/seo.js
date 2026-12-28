const DEFAULT_TITLE = 'LELOM — Sports Player Auction Platform';
const DEFAULT_DESC =
  'Run live cricket, football, volleyball & kabaddi player auctions with smart purse limits, custom registration, UPI QR payments, PDF player cards, and real-time projector screen.';
const DEFAULT_IMAGE = 'https://lelom-complete-auction.vercel.app/lelom-logo.jpg';

function upsertMeta(attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function updateDocumentSeo({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  image = DEFAULT_IMAGE,
  url = '',
} = {}) {
  if (typeof document === 'undefined') return;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lelom-complete-auction.vercel.app';
  const resolvedImage = image
    ? image.startsWith('http') || image.startsWith('data:')
      ? image
      : `${origin}${image}`
    : DEFAULT_IMAGE;
  const resolvedUrl = url || (typeof window !== 'undefined' ? window.location.href : origin);

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', 'LELOM Sports Auction');
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:image', resolvedImage);
  upsertMeta('property', 'og:url', resolvedUrl);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', resolvedImage);
}

export function resetDocumentSeo() {
  updateDocumentSeo({
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    image: DEFAULT_IMAGE,
  });
}
