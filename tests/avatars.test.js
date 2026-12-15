// Profile pictures (scripts/core/avatars.js, utils/avatar-image.js, utils/avatars.js): what an upload has to be,
// that only its pixels are ever kept, who can put one up, and the default picture's colors.
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jpeg from 'jpeg-js';
import jwt from 'jsonwebtoken';
import { AVATAR, DEFAULT_COLORS, avatarSrc, canUpload, cleanAvatarId, cleanUpload, defaultColors, uploadableAt } from '../scripts/core/avatars.js';
import { processImage, shrink } from '../utils/avatar-image.js';
import avatarApi from '../utils/avatars.js';
import { ARCHIVED } from '../utils/account-deletion.js';

const DAY = 24 * 60 * 60 * 1000;
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// A JPEG of a gradient, as the profile page's crop sends it.
function photo(width = AVATAR.size, height = AVATAR.size) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([x % 256, y % 256, 120, 255], (y * width + x) * 4);
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 90).data);
}

// The same JPEG with what a phone adds: an EXIF block holding a location, and something tucked in after the end.
function withSecrets(bytes) {
  const payload = Buffer.from('Exif\0\0GPSSECRET-35.2271,-80.8431');
  const length = Buffer.alloc(2);
  length.writeUInt16BE(payload.length + 2);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), length, payload]);
  return Buffer.concat([bytes.subarray(0, 2), app1, bytes.subarray(2), Buffer.from('TRAILING-SECRET')]);
}

test('only the pixels of an upload are kept: no location, no trailing data', () => {
  const sent = withSecrets(photo());
  assert.ok(sent.includes('GPSSECRET') && sent.includes('TRAILING-SECRET'));
  const kept = processImage(sent);
  assert.ok(kept);
  for (const buf of [kept.big, kept.small]) {
    assert.ok(!buf.includes('GPSSECRET'));
    assert.ok(!buf.includes('Exif'));
    assert.ok(!buf.includes('TRAILING-SECRET'));
    assert.deepEqual([...buf.subarray(0, 2)], [0xff, 0xd8]); // still a JPEG
  }
  assert.equal(jpeg.decode(kept.big).width, AVATAR.size);
  const small = jpeg.decode(kept.small);
  assert.equal(small.width, AVATAR.small);
  assert.equal(small.height, AVATAR.small);
});

test('an upload that is the wrong size, not a JPEG or too big is turned away', () => {
  assert.equal(processImage(photo(AVATAR.size, AVATAR.size - 1)), null);
  assert.equal(processImage(photo(512, 512)), null);
  assert.equal(processImage(Buffer.from('not a picture at all')), null);
  assert.equal(processImage(Buffer.alloc(0)), null);
  assert.equal(processImage('a string'), null);
  assert.equal(processImage(Buffer.alloc(AVATAR.maxBytes + 1, 0xff)), null);
});

test('shrinking averages every pixel each new one covers', () => {
  // A 2x2 of black and white becomes one grey pixel.
  const data = Uint8Array.from([0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  const out = shrink({ data, width: 2, height: 2 }, 1);
  assert.deepEqual([...out.data], [128, 128, 128, 255]);
  // A size that doesn't divide evenly still covers the whole picture.
  const flat = Uint8Array.from({ length: 256 * 256 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 40));
  const shrunk = shrink({ data: flat, width: 256, height: 256 }, AVATAR.small);
  assert.ok(shrunk.data.every((v, i) => v === (i % 4 === 3 ? 255 : 40)));
});

test('cleanUpload() takes a JPEG data URL of at most maxBytes and nothing else', () => {
  const ok = `data:image/jpeg;base64,${photo().toString('base64')}`;
  assert.equal(cleanUpload({ image: ok }), ok.split(',')[1]);
  assert.equal(cleanUpload({ image: ok.replace('jpeg', 'png') }), null);
  assert.equal(cleanUpload({ image: 'data:image/jpeg;base64,' }), null);
  assert.equal(cleanUpload({ image: 'data:image/jpeg;base64,not base64!' }), null);
  assert.equal(cleanUpload({ image: { $ne: null } }), null);
  assert.equal(cleanUpload({ image: ['x'] }), null);
  assert.equal(cleanUpload(null), null);
  assert.equal(cleanUpload('data:image/jpeg;base64,AAAA'), null);
  const big = `data:image/jpeg;base64,${Buffer.alloc(AVATAR.maxBytes + 3).toString('base64')}`;
  assert.equal(cleanUpload({ image: big }), null);
  const justFits = `data:image/jpeg;base64,${Buffer.alloc(AVATAR.maxBytes).toString('base64')}`;
  assert.ok(cleanUpload({ image: justFits }));
});

test('a picture id is a 24-character hex id and nothing else', () => {
  assert.equal(cleanAvatarId('0123456789abcdef01234567'), '0123456789abcdef01234567');
  for (const bad of ['0123456789ABCDEF01234567', '0123456789abcdef0123456', '0123456789abcdef012345678', { $ne: null }, null, 7, '../../etc']) {
    assert.equal(cleanAvatarId(bad), null);
  }
  assert.equal(avatarSrc('0123456789abcdef01234567'), '/api/leaderboard?action=avatar&id=0123456789abcdef01234567');
  assert.match(avatarSrc('0123456789abcdef01234567', { small: true }), /&s=small$/);
});

test(`an account can put up a picture once it's ${AVATAR.minAgeDays} days old`, () => {
  const joined = new Date('2026-12-01T12:00:00Z');
  assert.equal(uploadableAt(joined).getTime(), joined.getTime() + AVATAR.minAgeDays * DAY);
  assert.ok(!canUpload(joined, new Date(joined.getTime() + AVATAR.minAgeDays * DAY - 1)));
  assert.ok(canUpload(joined, new Date(joined.getTime() + AVATAR.minAgeDays * DAY)));
  assert.ok(canUpload('2020-01-01', new Date('2026-12-15')));
  // An account with no date counts from now, so it waits rather than getting through.
  assert.ok(!canUpload('not a date'));
});

test('the default picture is the same for a name every time, and names spread over the colors', () => {
  assert.deepEqual(defaultColors('carson'), defaultColors('carson'));
  assert.ok(DEFAULT_COLORS.includes(defaultColors('')));
  assert.ok(DEFAULT_COLORS.includes(defaultColors(null)));
  const used = new Set(Array.from({ length: 200 }, (_, i) => defaultColors(`player${i}`)));
  assert.equal(used.size, DEFAULT_COLORS.length);
  for (const { bg, ink } of DEFAULT_COLORS) assert.match(`${bg}${ink}`, /^#[0-9a-f]{6}#[0-9a-f]{6}$/);
});

test('pictures go with the account: archived on deletion, renamed with it, indexed by player', () => {
  assert.ok(ARCHIVED.includes('avatars'));
  assert.match(read('utils/rename.js'), /\['avatars', 'username'\]/);
  assert.match(read('utils/db.js'), /avatars: \[\{ userId: 1 \}/);
});

function call({ method = 'GET', query = {}, body, user } = {}) {
  const res = {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
  };
  const cookie = user ? `authToken=${jwt.sign(user, process.env.JWT_SECRET)}` : undefined;
  return Promise.resolve(avatarApi({ method, query: { action: 'avatar', ...query }, headers: { cookie }, body }, res)).then(() => res);
}

test('the endpoint turns away strangers and junk before touching the database', async () => {
  const missing = await call({ query: { id: { $ne: null } } });
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.headers['cache-control'], 'no-store');
  assert.equal((await call({ query: { id: '../x' } })).statusCode, 404);
  assert.equal((await call({ method: 'POST', body: { do: 'remove' } })).statusCode, 401);
  const user = { userId: '0123456789abcdef01234567', username: 'carson' };
  assert.equal((await call({ method: 'POST', user, body: { do: 'upload', image: 'data:image/png;base64,AAAA' } })).statusCode, 400);
  assert.equal((await call({ method: 'POST', user, body: { do: 'upload', image: { $gt: '' } } })).statusCode, 400);
  assert.equal((await call({ method: 'POST', user, body: { do: 'report', id: { $ne: null } } })).statusCode, 400);
  assert.equal((await call({ method: 'POST', user, body: { do: 'nope' } })).statusCode, 400);
  assert.equal((await call({ method: 'DELETE', user })).statusCode, 405);
});

test('the profile page sends what the API takes', () => {
  const page = read('pages/profile.html');
  assert.match(page, /AVATAR\.size/);
  assert.match(page, /image\/jpeg/);
  assert.match(page, /AVATAR\.maxBytes/);
});
