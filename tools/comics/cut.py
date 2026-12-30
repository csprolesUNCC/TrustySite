#!/usr/bin/env python3
"""Cuts a comic episode's scans into the moving pieces its animated version is made of.

    pip install numpy pillow scipy
    python3 tools/comics/cut.py s1e1          # every scene
    python3 tools/comics/cut.py s1e1 4 22     # just these

A new episode starts with sheets.py, which numbers every mark in every panel, so its pieces are lists of numbers.

Reads tools/comics/<episode>.py (which pieces to cut, in the scans' own pixels) and writes, next to the scans, a
motion/ folder: page-<n>.webp (each page's pencil lines on nothing), scene-<n>.webp (one sheet of pieces per scene)
and art.json (where each piece sits on its sheet and on the page). scripts/content/comic-player.js draws them.
"""
import importlib.util
import json
import os
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

import blobs

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
SCALE = 4         # pieces are kept this much bigger than the scan, so a panel can fill a screen (a scene can say its own)
PAGE_SCALE = 1.5  # whole pages are only seen from further away
PAD = 8           # empty pixels around each piece on its sheet (the player wobbles the lines a little)
INK = (30, 30, 35)
# Colored pencil, for the few things that get any (a scene's "tint": the color, then the pieces it goes on). Paper is
# plain paper: a head or a bubble things can pass behind.
PENCILS = {'potato': (214, 158, 72), 'tear': (96, 172, 230), 'gold': (240, 190, 40), 'paper': (253, 251, 244)}


def pencil(path):
    """How dark the pencil is at every pixel, 0 to about .8, with the paper, its shadows and its ruled lines gone, and
    how blue the ruled lines are."""
    im = np.asarray(Image.open(path).convert('RGB')).astype('float32')
    h, w = im.shape[:2]
    dark = []
    for c in range(3):
        ch = im[..., c]
        # The paper's own brightness: a closing on a quarter-size copy wipes every line off it.
        small = np.asarray(Image.fromarray(nd.gaussian_filter(ch, .8)).resize((w // 4, h // 4), Image.BILINEAR))
        paper = nd.gaussian_filter(nd.grey_closing(small, size=(7, 7)), 3.5)
        paper = np.asarray(Image.fromarray(paper).resize((w, h), Image.BICUBIC))
        dark.append(1 - ch / np.maximum(paper, 1))
    r, g, b = dark
    k = np.minimum(np.minimum(r, b), g)
    # Pencil darkens red, green and blue alike. A blue rule darkens red most, the red margin darkens blue most.
    # How blue the rule is at each spot: the middle value along it, so a pencil line crossing it doesn't count.
    blue = nd.uniform_filter1d(nd.percentile_filter(np.clip(r - b, -.05, .3), 50, size=(1, 61)), 31, axis=1)
    rule = np.clip((blue - .02) / .015, 0, 1)
    # Where the pencil layer still shows the rule itself (it's printed darker in places), take that much off too.
    along = nd.percentile_filter(k, 60, size=(1, 61))
    along = np.where(along < .2, along + .05, 0)
    k = k - rule * np.maximum(1.1 * np.maximum(blue, 0) + .035, along) - .8 * np.maximum(b - r - .04, 0)
    # The red margin the same way, up and down.
    red = nd.percentile_filter(b - r, 50, size=(61, 1))
    k = k - np.where(red > .02, np.clip(nd.percentile_filter(k, 60, size=(61, 1)), 0, .3) + .1, 0)
    # A thin, faint stretch lying on a rule is what's left of it.
    up = np.pad(k, ((3, 0), (0, 0)))[:-3]
    down = np.pad(k, ((0, 3), (0, 0)))[3:]
    thin = (k > .04) & (k < .2) & (np.maximum(up, down) < .08) & (rule > .3)
    k = np.where(nd.binary_dilation(nd.binary_opening(thin, np.ones((1, 5))), np.ones((3, 1))) & (k < .2), np.minimum(k, .03), k)
    # What's left of the rules and the paper's specks: anything tiny on its own, or a flat dash lying on a rule.
    lab, n = nd.label(k > .07, np.ones((3, 3)))
    if n:
        ids = np.arange(n + 1)
        size = nd.sum_labels(np.ones_like(k), lab, ids)
        on = nd.mean(rule, lab, ids)
        peak = nd.maximum(k, lab, ids)
        tall = np.array([0] + [s[0].stop - s[0].start for s in nd.find_objects(lab)])
        wide = np.array([0] + [s[1].stop - s[1].start for s in nd.find_objects(lab)])
        junk = (size < 5) | ((tall < 5) & (on > .3) & (wide > tall)) | ((size < 14) & (peak < .16))
        k = np.where(junk[lab] & (lab > 0), 0, k)
    return k, blue


def ruled_lines(blue):
    """Where the paper's own lines are, so the player rules its page in the same places: each line's height at the left
    and right edges."""
    h, w = blue.shape
    xs = np.arange(120, w - 60, 40)
    best = None
    for slope in np.arange(-.02, .0201, .001):
        ys = np.arange(h)[:, None] + slope * (xs - w / 2)
        row = nd.map_coordinates(np.maximum(blue, 0), [ys, np.broadcast_to(xs, ys.shape)], order=1).mean(1)
        if best is None or (row ** 2).sum() > best[0]:
            best = ((row ** 2).sum(), slope, row)
    _, slope, row = best
    row = nd.gaussian_filter1d(row, 1.2)
    tops = np.nonzero((row == nd.maximum_filter1d(row, 21)) & (row > row.max() * .25))[0]
    return [[round(float(y - slope * w / 2), 1), round(float(y + slope * w / 2), 1)] for y in tops]


def colored_in(a, color, size):
    """A piece's outline colored in with a pencil: strokes across what it closes off, a gap or two in it allowed."""
    pad = 6 * size
    ink = np.pad(a > .3, pad)
    r = int(4.5 * size)
    near = nd.distance_transform_edt(~ink) < r
    inside = nd.binary_fill_holes(near)
    inside = nd.distance_transform_edt(inside) > r + .4 * size
    inside = inside[pad:-pad, pad:-pad]
    if color == 'paper':
        return nd.gaussian_filter(inside.astype('float32'), .2 * size), PENCILS[color]
    h, w = a.shape
    y, x = np.mgrid[0:h, 0:w] / size
    rough = nd.gaussian_filter(np.random.default_rng(h * w).random((h, w)), .35 * size)
    rough = (rough - rough.mean()) / rough.std()
    strokes = np.sin((x * .8 + y + .5 * np.sin(y * .7)) * 2.4 + rough * .35)
    m = np.clip(.5 + .22 * strokes + .06 * rough, 0, .85) * nd.gaussian_filter(inside.astype('float32'), .25 * size)
    return m, PENCILS[color]


def bigger(k, scale):
    h, w = k.shape
    return np.asarray(Image.fromarray(k.astype('float32')).resize((round(w * scale), round(h * scale)), Image.LANCZOS))


def polygon(shape):
    """[x0, y0, x1, y1] or a list of points."""
    if isinstance(shape[0], (int, float)):
        x0, y0, x1, y1 = shape
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return [tuple(p) for p in shape]


def mask(shapes, box, scale):
    x0, y0, x1, y1 = box
    im = Image.new('L', (round((x1 - x0) * scale), round((y1 - y0) * scale)))
    d = ImageDraw.Draw(im)
    for shape in shapes:
        d.polygon([((x - x0) * scale, (y - y0) * scale) for x, y in polygon(shape)], fill=255)
    return np.asarray(im) > 0


def as_list(shapes):
    """A piece's area is one shape or several: a list of [x, y] points is one, a list of those (or of boxes) several."""
    first = shapes[0]
    if isinstance(first, (int, float)) or (len(first) == 2 and isinstance(first[0], (int, float))):
        return [shapes]
    return shapes


def ink_image(alpha, tint=None):
    """Ink over nothing, or over colored pencil: tint is how thick that is and its color, everywhere."""
    if tint is None:
        a = np.clip(alpha * 255, 0, 255).astype('uint8')
        im = Image.new('RGBA', (a.shape[1], a.shape[0]), INK + (0,))
        im.putalpha(Image.fromarray(a))
        return im
    m, rgb = tint
    under = m * (1 - alpha)
    a = alpha + under
    out = (np.array(INK)[None, None] * alpha[..., None] + rgb * under[..., None]) / np.maximum(a, .001)[..., None]
    out = np.where(a[..., None] > .001, out, np.where(rgb.any(-1, keepdims=True), rgb, np.array(INK)))
    return Image.fromarray(np.dstack([out, a * 255]).clip(0, 255).astype('uint8'), 'RGBA')


def save(im, path):
    im.save(path, 'WEBP', quality=60, alpha_quality=75, method=5)


def load(episode):
    spec = importlib.util.spec_from_file_location(episode, HERE / f'{episode}.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def page_ink(episode, mod, n):
    """pencil() of a page, kept until the scan or this file changes."""
    scan, kept = ROOT / mod.FOLDER / f'p{n}.jpg', Path(tempfile.gettempdir()) / f'comic-{episode}-{n}.npy'
    if not kept.exists() or kept.stat().st_mtime < max(scan.stat().st_mtime, Path(__file__).stat().st_mtime):
        part = kept.with_suffix(f'.{os.getpid()}.npy')
        np.save(part, np.stack(pencil(scan)))
        part.replace(kept)
    return np.load(kept)


def numbered(k, scene):
    """A panel's marks, numbered (blobs.py), the box of the page they're in, the panel's outline, how dark its ink is and where its
    drawn border is. A scene with
    rough "corners" has its drawn border found; "more" is where it sticks out of it (a hat, a cloud)."""
    pts = blobs.snap(k, [list(p) for p in scene['corners']], scene.get('reach', blobs.REACH)) if 'corners' in scene else [list(p) for p in polygon(scene['panel'])]
    more = as_list(scene['more']) if 'more' in scene else []
    every = pts + [p for shape in more for p in polygon(shape)]
    box = (max(0, int(min(p[0] for p in every)) - 2), max(0, int(min(p[1] for p in every)) - 2),
           min(k.shape[1], int(max(p[0] for p in every)) + 3), min(k.shape[0], int(max(p[1] for p in every)) + 3))
    inside = mask([pts, *more], box, 1)
    border = None
    if 'corners' in scene:
        im = Image.new('L', (box[2] - box[0], box[3] - box[1]))
        ImageDraw.Draw(im).line([(x - box[0], y - box[1]) for x, y in pts + pts[:1]], fill=255, width=round(blobs.BORDER * 2))
        border = np.asarray(im) > 0
    if 'omit' in scene:
        inside = inside & ~mask(as_list(scene['omit']), box, 1)
    part = k[box[1]:box[3], box[0]:box[2]]
    ink = scene.get('ink') or blobs.pressed(part, inside if border is None else inside & ~border)
    return blobs.number(part, inside, border, ink[0]), box, pts, ink, border


def cut_page(args):
    episode, n = args
    mod = load(episode)
    k, blue = page_ink(episode, mod, n)
    page = k.copy()
    omit = mod.PAGES[n].get('omit')
    if omit:
        page[mask(as_list(omit), (0, 0, k.shape[1], k.shape[0]), 1)] = 0
    lo, hi = mod.PAGES[n].get('ink', (.09, .25))
    save(ink_image(np.clip((bigger(page, PAGE_SCALE) - lo) / (hi - lo), 0, 1)), ROOT / mod.FOLDER / 'motion' / f'page-{n}.webp')
    return n, {'size': [k.shape[1], k.shape[0]], 'rules': ruled_lines(blue), 'margin': mod.PAGES[n]['margin']}


def cut_scene(args):
    episode, i = args
    mod = load(episode)
    scene = mod.SCENES[i]
    k = page_ink(episode, mod, scene['page'])[0]
    by_number = any(isinstance(shapes, str) for shapes in scene['cut'].values())
    if by_number:
        marks, box, pts, ink, border = numbered(k, scene)
        if scene.get('marks', marks.max()) != marks.max():
            raise SystemExit(f'scene {i} has {marks.max()} marks now, not {scene["marks"]}: look at its sheet again')
    else:
        pts, ink = polygon(scene['panel']), scene.get('ink', (.09, .25))
        every = pts + [p for shapes in scene['cut'].values() for s in as_list(shapes) for p in polygon(s)]
        box = (max(0, int(min(p[0] for p in every)) - 2), max(0, int(min(p[1] for p in every)) - 2),
               min(k.shape[1], int(max(p[0] for p in every)) + 3), min(k.shape[0], int(max(p[1] for p in every)) + 3))
    lo, hi = ink
    size = scene.get('scale', SCALE)
    a = np.clip((bigger(k[box[1]:box[3], box[0]:box[2]], size) - lo) / (hi - lo), 0, 1)
    omit = scene.get('omit')
    if omit:
        a[mask(as_list(omit), box, size)] = 0
    # Each piece takes the lines inside its area that no piece before it took; the panel keeps the rest.
    pieces = {}
    left = np.ones(a.shape, bool)
    for name, shapes in scene['cut'].items():
        m = (blobs.grown(blobs.area(shapes, marks, box[0], box[1], border), size) if isinstance(shapes, str) else mask(as_list(shapes), box, size))[:a.shape[0], :a.shape[1]] & left
        left &= ~m
        pieces[name] = a * m
    pieces.pop('junk', None)  # what shows through from the back of the page, and the like: nobody's
    pieces = {'panel': a * (left & mask([pts, *(as_list(scene['more']) if 'more' in scene else [])], box, size)), **pieces}
    # Pack them onto one sheet, tallest first, in rows.
    crops = []
    for name, p in pieces.items():
        ys, xs = np.nonzero(p > .02)
        if not len(ys):
            print(f'scene {i}: nothing in "{name}"')
            continue
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crops.append((name, p[y0:y1, x0:x1], x0, y0))
    width = max(c[1].shape[1] for c in crops) + PAD * 2
    width = max(width, min(2048, int((sum((c[1].shape[0] + PAD) * (c[1].shape[1] + PAD) for c in crops)) ** .5) + PAD))
    x = y = PAD
    row = 0
    spots = {}
    for name, p, px, py in sorted(crops, key=lambda c: -c[1].shape[0]):
        h, w = p.shape
        if x + w + PAD > width:
            x, y, row = PAD, y + row + PAD, 0
        spots[name] = (x, y, w, h, px, py)
        x += w + PAD
        row = max(row, h)
    sheet = np.zeros((y + row + PAD, width), 'float32')
    colors = {name: color for color, names in scene.get('tint', {}).items() for name in names.split()}
    thick, rgb = np.zeros(sheet.shape, 'float32'), np.zeros(sheet.shape + (3,), 'float32')
    for name, p, *_ in crops:
        sx, sy, w, h, *_ = spots[name]
        sheet[sy:sy + h, sx:sx + w] = p
        if name in colors:
            thick[sy:sy + h, sx:sx + w], rgb[sy:sy + h, sx:sx + w] = colored_in(p, colors[name], size)
    save(ink_image(sheet, (thick, rgb) if colors else None), ROOT / mod.FOLDER / 'motion' / f'scene-{i}.webp')
    # Drawn in this order: what other pieces go on top of (heads and bubbles with paper in them) comes first
    backs = scene.get('tint', {}).get('paper', '').split()
    order = sorted((c[0] for c in crops), key=lambda name: 0 if name == 'panel' else 1 if name in backs else 2)
    return i, {
        'page': scene['page'],
        'scale': size,
        'panel': [list(p) for p in pts],
        # name: where it is on the sheet (x, y, width, height), then its top left corner on the page
        'pieces': {name: [*map(int, spots[name][:4]), round(box[0] + spots[name][4] / size, 1), round(box[1] + spots[name][5] / size, 1)]
                   for name in order},
    }


def main():
    episode, *only = sys.argv[1:]
    mod = load(episode)
    out = ROOT / mod.FOLDER / 'motion'
    out.mkdir(exist_ok=True)
    art = json.loads((out / 'art.json').read_text()) if only else {'pageScale': PAGE_SCALE, 'pages': {}, 'scenes': {}}
    with ProcessPoolExecutor() as pool:
        if not only:
            for n, page in pool.map(cut_page, [(episode, n) for n in mod.PAGES]):
                art['pages'][str(n)] = page
        for i, scene in pool.map(cut_scene, [(episode, int(n)) for n in only] or [(episode, i) for i in range(len(mod.SCENES))]):
            art['scenes'][str(i)] = scene
    (out / 'art.json').write_text(json.dumps(art, separators=(',', ':')) + '\n')
    files = [f for f in out.iterdir()]
    print(f'{len(files)} files, {sum(f.stat().st_size for f in files) // 1024} KB')


if __name__ == '__main__':
    main()
