import jpeg from 'jpeg-js';
import { AVATAR } from '../scripts/core/avatars.js';

// The pixels of profile pictures (utils/avatars.js): decoding what a player sends and encoding it again. No database
// or settings, so the pretend API (tools/dev-server.mjs) and the tests use the same code.

// Shrinks a square RGBA image to `size` by averaging every source pixel each new one covers (with fractions at
// the edges), which keeps a downscaled photo smooth instead of grainy.
export function shrink({ data, width, height }, size) {
    const out = new Uint8Array(size * size * 4);
    const sx = width / size;
    const sy = height / size;
    for (let oy = 0; oy < size; oy++) {
        const y0 = oy * sy;
        const y1 = y0 + sy;
        for (let ox = 0; ox < size; ox++) {
            const x0 = ox * sx;
            const x1 = x0 + sx;
            let r = 0; let g = 0; let b = 0; let total = 0;
            for (let y = Math.floor(y0); y < Math.min(Math.ceil(y1), height); y++) {
                const wy = Math.min(y + 1, y1) - Math.max(y, y0);
                for (let x = Math.floor(x0); x < Math.min(Math.ceil(x1), width); x++) {
                    const w = wy * (Math.min(x + 1, x1) - Math.max(x, x0));
                    const i = (y * width + x) * 4;
                    r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w;
                    total += w;
                }
            }
            const o = (oy * size + ox) * 4;
            out[o] = Math.round(r / total);
            out[o + 1] = Math.round(g / total);
            out[o + 2] = Math.round(b / total);
            out[o + 3] = 255;
        }
    }
    return { data: out, width: size, height: size };
}

/**
 * Decodes an uploaded JPEG and encodes its pixels again, at AVATAR.size and AVATAR.small. Only pixels survive: no
 * metadata (a phone's photo location, the camera), comments or anything tucked in after the image.
 * @param {Buffer} bytes
 * @returns {{ big: Buffer, small: Buffer }|null} null if it isn't a JPEG of exactly AVATAR.size square.
 */
export function processImage(bytes) {
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > AVATAR.maxBytes) return null;
    let image;
    try {
        // The limits stop a small file that claims to be huge from using up the function's memory.
        image = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 32 });
    } catch {
        return null;
    }
    if (!image || image.width !== AVATAR.size || image.height !== AVATAR.size) return null;
    const pixels = { data: image.data, width: image.width, height: image.height };
    return {
        big: Buffer.from(jpeg.encode(pixels, AVATAR.quality).data),
        small: Buffer.from(jpeg.encode(shrink(pixels, AVATAR.small), AVATAR.quality).data),
    };
}
