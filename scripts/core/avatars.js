// Profile pictures: the rules shared by the pages (scripts/core/site.js, pages/profile.html, pages/admin.html),
// the API (utils/avatars.js) and the pretend API (tools/dev-server.mjs). Pure, no DOM.
//
// A player picks a photo on their own profile, crops it to a square there, and the page sends it as a
// AVATAR.size-pixel JPEG. The server never keeps what was sent: it decodes the pixels and encodes them again
// (which drops anything hidden in the file, such as the location a phone writes into a photo), at AVATAR.size and
// AVATAR.small. Everyone without one gets a default: Trusty's face in a color picked from their name.
//   minAgeDays: an account has to be this old to put up a picture (like HayPay), so a fresh account can't post
//     something and vanish. perDay: pictures one account can put up in a day.
//   hideAt: this many reports from different players take a picture down until an admin looks at it.
//   maxBytes: the largest upload accepted (the page sends about 20 to 40 KB).

export const AVATAR = {
  size: 256,
  small: 96,
  quality: 85,
  maxBytes: 200 * 1024,
  minAgeDays: 7,
  perDay: 5,
  hideAt: 3,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ID = /^[0-9a-f]{24}$/;

/** A picture's id as the API gives it (a 24-character hex ObjectId), or null. */
export const cleanAvatarId = (id) => (typeof id === 'string' && ID.test(id) ? id : null);

/**
 * Where a picture is served. A new picture always gets a new id, so the address never changes what it shows and
 * browsers can keep it.
 * @param {string} id
 * @param {{ small?: boolean }} [options] - `small`: the AVATAR.small copy, for boards and the header.
 */
export const avatarSrc = (id, { small = false } = {}) => `/api/leaderboard?action=avatar&id=${id}${small ? '&s=small' : ''}`;

/**
 * @param {Date|string|number} joined - When the account was made.
 * @returns {Date} When it can put up a picture.
 */
export function uploadableAt(joined) {
  const start = new Date(joined).getTime();
  return new Date((Number.isFinite(start) ? start : Date.now()) + AVATAR.minAgeDays * DAY_MS);
}

/** Whether an account made at `joined` can put up a picture at `now`. */
export const canUpload = (joined, now = new Date()) => uploadableAt(joined) <= now;

// What the page sends: a JPEG as a data URL.
const JPEG_DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * An upload as sent to the API, checked as far as it can be without decoding it: the base64 of a JPEG of at most
 * AVATAR.maxBytes, or null. utils/avatars.js decodes it and checks the rest.
 * @param {unknown} body
 * @returns {string|null}
 */
export function cleanUpload(body) {
  const image = body && typeof body === 'object' ? body.image : null;
  if (typeof image !== 'string' || image.length > AVATAR.maxBytes * 1.4 + 64) return null;
  const match = JPEG_DATA_URL.exec(image);
  if (!match) return null;
  // base64 is 4 characters for every 3 bytes, less the padding.
  const bytes = (match[1].length / 4) * 3 - (match[1].match(/=*$/)[0].length);
  return bytes > 0 && bytes <= AVATAR.maxBytes ? match[1] : null;
}

// The default picture's colors: a pale paper and Trusty's face drawn in a darker ink of the same color.
export const DEFAULT_COLORS = [
  { bg: '#fde8e4', ink: '#b3261e' }, // red
  { bg: '#e3edfb', ink: '#1f5fbf' }, // blue
  { bg: '#e2f3e8', ink: '#22744a' }, // green
  { bg: '#efe6fa', ink: '#6b3fb0' }, // purple
  { bg: '#fdf0dc', ink: '#a35a00' }, // orange
  { bg: '#ddf2f1', ink: '#16716f' }, // teal
  { bg: '#fbe5ef', ink: '#a8336a' }, // pink
  { bg: '#ecebe6', ink: '#4a4a52' }, // pencil
];

/** The default picture's colors for `name`: the same name always gets the same ones. */
export function defaultColors(name) {
  let hash = 0;
  for (const ch of String(name || '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return DEFAULT_COLORS[hash % DEFAULT_COLORS.length];
}
