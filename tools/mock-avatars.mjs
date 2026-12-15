// Profile pictures for the pretend API (tools/dev-server.mjs), kept in memory and forgotten on restart. Uploads go
// through the real decode and encode (utils/avatar-image.js), so a picture that the live site would turn away is
// turned away here too. A few of the sample players start with a made-up picture (a silhouette on a sunset, drawn
// here), neigh_sayer's has two reports waiting and tractorfan's was taken down by three, so the admin panel's
// Profile pictures panel has something to show. Everyone here is old enough to put one up.
import jpeg from 'jpeg-js';
import { randomBytes } from 'node:crypto';
import { processImage } from '../utils/avatar-image.js';
import { AVATAR, cleanAvatarId, cleanUpload } from '../scripts/core/avatars.js';

const SAMPLES = { luke: 30, hayhound: 140, stickfig: 200, margins: 260, gallop: 320, neigh_sayer: 5, tractorfan: 90 };

function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}

// A made-up "photo": a head and shoulders against a sunset in the given hue.
function samplePicture(hue) {
  const size = AVATAR.size;
  const data = new Uint8Array(size * size * 4);
  const dark = hsl((hue + 200) % 360, 0.25, 0.2);
  for (let y = 0; y < size; y++) {
    const sky = hsl((hue + (y / size) * 50) % 360, 0.65, 0.78 - (y / size) * 0.3);
    for (let x = 0; x < size; x++) {
      const head = (x - 128) ** 2 + (y - 104) ** 2 < 50 ** 2;
      const body = ((x - 128) / 104) ** 2 + ((y - 270) / 100) ** 2 < 1;
      const i = (y * size + x) * 4;
      const [r, g, b] = head || body ? dark : sky;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return processImage(Buffer.from(jpeg.encode({ data, width: size, height: size }, 90).data));
}

const newId = () => randomBytes(12).toString('hex');

export function mockAvatars({ logAdmin }) {
  const pictures = new Map(); // id -> { name, big, small, at, reports, reportedBy, hidden, cleared }
  const current = new Map(); // name -> id
  const blocked = new Map(); // name -> { at, by }

  const put = (name, images, extra = {}) => {
    const id = newId();
    pictures.set(id, { name, ...images, at: new Date(Date.now() - pictures.size * 36e5).toISOString(), reports: 0, reportedBy: new Set(), ...extra });
    return id;
  };
  for (const [name, hue] of Object.entries(SAMPLES)) {
    if (name === 'tractorfan') {
      put(name, samplePicture(hue), { reports: 3, reportedBy: new Set(['luke', 'margins', 'gallop']), hidden: true });
      continue;
    }
    const id = put(name, samplePicture(hue), name === 'neigh_sayer' ? { reports: 2, reportedBy: new Set(['luke', 'margins']) } : {});
    current.set(name, id);
  }

  const avatarOf = (name) => current.get(name) || null;
  const status = (name) => ({
    canUpload: true,
    uploadableAt: new Date(Date.now() - 864e5).toISOString(),
    blocked: blocked.has(name),
    hidden: [...pictures.values()].some((p) => p.name === name && p.hidden),
  });

  // ?action=avatar: GET a picture, POST upload, remove or report (as `me`, the pretend player).
  function api(req, url, body, me) {
    if (req.method === 'GET') {
      const picture = pictures.get(cleanAvatarId(url.searchParams.get('id')));
      if (!picture || picture.hidden) return [404, { error: 'No such picture' }];
      return [200, url.searchParams.get('s') === 'small' ? picture.small : picture.big, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' }];
    }
    if (!me) return [401, { error: 'Log in to do that.' }];
    if (body?.do === 'upload') {
      const data = cleanUpload(body);
      if (!data) return [400, { error: 'Send a square JPEG picture of at most 200 KB.' }];
      if (blocked.has(me)) return [403, { error: 'An admin has stopped this account from putting up profile pictures.' }];
      const images = processImage(Buffer.from(data, 'base64'));
      if (!images) return [400, { error: 'That picture couldn’t be read. Try a different one?' }];
      const old = current.get(me);
      if (old) pictures.delete(old);
      const id = put(me, images, { at: new Date().toISOString() });
      current.set(me, id);
      return [200, { avatar: id }];
    }
    if (body?.do === 'remove') {
      const old = current.get(me);
      if (old) pictures.delete(old);
      current.delete(me);
      return [200, { avatar: null }];
    }
    if (body?.do === 'report') {
      const id = cleanAvatarId(body.id);
      const picture = pictures.get(id);
      if (!picture || picture.hidden) return [404, { error: 'That picture was changed or taken down.' }];
      if (picture.name === me) return [400, { error: 'You can’t report your own picture.' }];
      if (picture.reportedBy.has(me)) return [200, { message: 'Already reported' }];
      picture.reportedBy.add(me);
      picture.reports += 1;
      if (!picture.cleared && picture.reports >= AVATAR.hideAt) {
        picture.hidden = true;
        if (current.get(picture.name) === id) current.delete(picture.name);
      }
      return [201, { message: 'Reported' }];
    }
    return [400, { error: 'Invalid request' }];
  }

  // The admin panel's Profile pictures panel (utils/avatars.js's listAvatars(), sendAvatarToAdmin(), moderateAvatar()).
  function list() {
    const shown = new Set(current.values());
    return {
      total: pictures.size,
      pictures: [...pictures.entries()]
        .map(([id, p]) => ({ id, name: p.name, at: p.at, reports: p.reports, hidden: Boolean(p.hidden), cleared: Boolean(p.cleared), showing: shown.has(id) }))
        .sort((a, b) => b.reports - a.reports || String(b.at).localeCompare(String(a.at))),
      blocked: [...blocked.entries()].map(([name, b]) => ({ userId: `mock-${name}`, name, at: b.at, by: b.by })),
    };
  }
  function adminPicture(url) {
    const picture = pictures.get(cleanAvatarId(url.searchParams.get('id')));
    return picture ? [200, picture.big, { 'Content-Type': 'image/jpeg' }] : [404, { error: 'No such picture' }];
  }
  function moderate(body, admin) {
    if (body.do === 'unblock') {
      const name = typeof body.userId === 'string' ? body.userId.replace(/^mock-/, '') : '';
      if (!blocked.delete(name)) return [409, { error: 'That account isn’t blocked any more.' }];
      logAdmin('avatar.unblock', 'Let an account put up profile pictures again', name);
      return [200, { ok: true }];
    }
    const id = cleanAvatarId(body.id);
    const picture = pictures.get(id);
    if (!id || !['remove', 'block', 'dismiss'].includes(body.do)) return [400, { error: 'Invalid request' }];
    if (!picture) return [409, { error: 'That picture was replaced or taken down since the page loaded.' }];
    if (body.do === 'dismiss') {
      const wasHidden = picture.hidden;
      Object.assign(picture, { reports: 0, cleared: true, hidden: false });
      if (wasHidden) {
        if (!current.has(picture.name)) current.set(picture.name, id);
        else pictures.delete(id);
      }
      logAdmin('avatar.dismiss', 'Cleared a profile picture’s reports', `${picture.name}’s picture`);
      return [200, { ok: true }];
    }
    pictures.delete(id);
    if (current.get(picture.name) === id) current.delete(picture.name);
    if (body.do === 'block') blocked.set(picture.name, { at: new Date().toISOString(), by: admin });
    logAdmin(body.do === 'block' ? 'avatar.block' : 'avatar.remove',
      body.do === 'block' ? 'Removed a profile picture and blocked new ones' : 'Removed a profile picture', `${picture.name}’s picture`);
    return [200, { ok: true }];
  }

  return { api, avatarOf, status, list, adminPicture, moderate };
}
