import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMediaUrl,
  decodeDataImageUrl,
  mediaDigest,
  resolveUpdatedImageUrl,
  resolveUpdatedSponsors,
  verifyMediaSignature,
} from './media.js';
import { sanitizeImageUrl } from './security.js';

const SAMPLE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SAMPLE_SVG = 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3C%2Fsvg%3E';

test('buildMediaUrl generates verifiable signed URLs for data images and leaves https empty/external untouched', () => {
  assert.equal(buildMediaUrl({ kind: 'player', tournamentId: 3, recordId: 12, field: 'photo', rawUrl: '' }), '');
  assert.equal(
    buildMediaUrl({
      kind: 'player',
      tournamentId: 3,
      recordId: 12,
      field: 'photo',
      rawUrl: 'https://cdn.example.com/p1.jpg',
    }),
    'https://cdn.example.com/p1.jpg'
  );

  const url = buildMediaUrl({
    kind: 'player',
    tournamentId: 3,
    recordId: 12,
    field: 'photo',
    rawUrl: SAMPLE_PNG,
  });
  assert.match(url, /^\/api\/media\/player\/12\/photo\?t=3&v=[a-f0-9]{12}&sig=[a-f0-9]{24}$/);

  const parsed = new URL(`https://lelom.test${url}`);
  const v = parsed.searchParams.get('v');
  const sig = parsed.searchParams.get('sig');
  assert.equal(v, mediaDigest(SAMPLE_PNG));
  assert.equal(verifyMediaSignature(`player:3:12:photo:${v}`, sig), true);
  assert.equal(verifyMediaSignature(`player:3:13:photo:${v}`, sig), false);
});

test('decodeDataImageUrl decodes base64 PNG and utf8 SVG properly', () => {
  const png = decodeDataImageUrl(SAMPLE_PNG);
  assert.equal(png?.contentType, 'image/png');
  assert.ok(Buffer.isBuffer(png?.buffer) && png.buffer.length > 0);

  const svg = decodeDataImageUrl(SAMPLE_SVG);
  assert.equal(svg?.contentType, 'image/svg+xml');
  assert.equal(svg?.buffer.toString('utf8'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
});

test('resolveUpdatedImageUrl preserves stored data image when client echoes /api/media URL', () => {
  const mediaUrl = buildMediaUrl({
    kind: 'team',
    tournamentId: 7,
    recordId: 9,
    field: 'logo',
    rawUrl: SAMPLE_PNG,
  });

  assert.equal(resolveUpdatedImageUrl(mediaUrl, SAMPLE_PNG, sanitizeImageUrl), SAMPLE_PNG);
  assert.equal(resolveUpdatedImageUrl('', SAMPLE_PNG, sanitizeImageUrl), '');
  assert.equal(resolveUpdatedImageUrl(undefined, SAMPLE_PNG, sanitizeImageUrl), SAMPLE_PNG);
  assert.equal(
    resolveUpdatedImageUrl('https://example.com/new.png', SAMPLE_PNG, sanitizeImageUrl),
    'https://example.com/new.png'
  );
});

test('resolveUpdatedSponsors restores sponsor logos by digest even if reordered', () => {
  const existingJson = JSON.stringify([
    { name: 'Alpha', tier: 'TITLE', logo_url: SAMPLE_PNG },
    { name: 'Beta', tier: 'CO', logo_url: SAMPLE_SVG },
  ]);

  const pngUrl = buildMediaUrl({
    kind: 'tournament',
    tournamentId: 5,
    recordId: 5,
    field: 'sponsor',
    rawUrl: SAMPLE_PNG,
  });
  const svgUrl = buildMediaUrl({
    kind: 'tournament',
    tournamentId: 5,
    recordId: 5,
    field: 'sponsor',
    rawUrl: SAMPLE_SVG,
  });

  const resolved = resolveUpdatedSponsors(
    [
      { name: 'Beta Updated', tier: 'CO', logo_url: svgUrl },
      { name: 'Alpha', tier: 'TITLE', logo_url: pngUrl },
    ],
    existingJson,
    (list) => list.map((sp) => ({ ...sp, logo_url: sanitizeImageUrl(sp.logo_url) }))
  );

  assert.equal(resolved[0].name, 'Beta Updated');
  assert.equal(resolved[0].logo_url, SAMPLE_SVG);
  assert.equal(resolved[1].logo_url, SAMPLE_PNG);
});
