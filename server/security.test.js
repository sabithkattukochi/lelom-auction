import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, escapeHtml, isAllowedCorsOrigin, sanitizeImageUrl } from './security.js';
import { canAccessTournamentViewer, normalizeVisibility } from './db.js';

test('escapeHtml neutralizes HTML injection characters', () => {
  assert.equal(
    escapeHtml('<script>alert("xss")</script> & \'test\''),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
  );
});

test('sanitizeImageUrl allows safe image data/https URLs and blocks javascript/svg scripts', () => {
  assert.equal(sanitizeImageUrl(''), '');
  assert.equal(
    sanitizeImageUrl('data:image/png;base64,AAAA'),
    'data:image/png;base64,AAAA'
  );
  assert.equal(
    sanitizeImageUrl('https://example.com/logo.png'),
    'https://example.com/logo.png'
  );
  assert.throws(() => sanitizeImageUrl('javascript:alert(1)'), /http/i);
  assert.throws(() => sanitizeImageUrl('data:text/html,<script>alert(1)</script>'), /Invalid image data/i);
  assert.throws(
    () => sanitizeImageUrl('data:image/svg+xml;utf8,<svg onload="alert(1)"></svg>'),
    /Unsafe SVG/i
  );
});

test('createRateLimiter blocks requests past threshold with 429', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
  const req = { headers: {}, ip: '1.2.3.4' };
  let statusCode = 200;
  let nextCount = 0;
  const makeRes = () => ({
    setHeader() {},
    status(c) {
      statusCode = c;
      return { json() {} };
    },
  });

  limiter(req, makeRes(), () => { nextCount++; });
  limiter(req, makeRes(), () => { nextCount++; });
  limiter(req, makeRes(), () => { nextCount++; });
  limiter(req, makeRes(), () => { nextCount++; });

  assert.equal(nextCount, 3);
  assert.equal(statusCode, 429);
});

test('canAccessTournamentViewer enforces PUBLIC, UNLISTED share key, and PRIVATE rules', () => {
  assert.equal(normalizeVisibility('unlisted'), 'UNLISTED');
  assert.equal(normalizeVisibility('invalid'), 'PUBLIC');

  assert.equal(canAccessTournamentViewer({ visibility: 'PUBLIC' }, { isOrganizer: false }), true);

  const unlisted = { visibility: 'UNLISTED', share_access_token: 'secret123' };
  assert.equal(canAccessTournamentViewer(unlisted, { isOrganizer: false, shareKey: '' }), false);
  assert.equal(canAccessTournamentViewer(unlisted, { isOrganizer: false, shareKey: 'wrong' }), false);
  assert.equal(canAccessTournamentViewer(unlisted, { isOrganizer: false, shareKey: 'secret123' }), true);
  assert.equal(canAccessTournamentViewer(unlisted, { isOrganizer: true, shareKey: '' }), true);

  const priv = { visibility: 'PRIVATE', share_access_token: 'secret123' };
  assert.equal(canAccessTournamentViewer(priv, { isOrganizer: false, shareKey: 'secret123' }), false);
  assert.equal(canAccessTournamentViewer(priv, { isOrganizer: true, shareKey: '' }), true);
});

test('isAllowedCorsOrigin allows LELOM and localhost origins and blocks unrelated origins', () => {
  assert.equal(isAllowedCorsOrigin('https://lelom-auction.vercel.app', { headers: {} }), true);
  assert.equal(isAllowedCorsOrigin('http://localhost:5173', { headers: {} }), true);
  assert.equal(isAllowedCorsOrigin('https://evil-site.example.com', { headers: { host: 'lelom-auction.vercel.app' } }), false);
});
