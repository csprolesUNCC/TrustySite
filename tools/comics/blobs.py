"""Finds a panel's drawn border and numbers every mark inside it, so an episode's spec (tools/comics/<episode>.py) can
say "head is 12 and 14" instead of tracing outlines. sheets.py draws the numbers; cut.py cuts by them."""
import re

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

REACH = 13     # how far from the corners' straight line a drawn border can wander, in the scan's pixels
BORDER = 3.2   # half a border line's width
CRUMB = 14     # a mark with fewer pixels than this belongs to the nearest bigger one


def snap(k, corners, reach=REACH):
    """The border drawn between rough corners: for each side, the darkest path from one end to the other."""
    soft = nd.gaussian_filter(k, .7)
    path = []
    for (x0, y0), (x1, y1) in zip(corners, corners[1:] + corners[:1]):
        n = int(max(abs(x1 - x0), abs(y1 - y0), 1))
        flat = abs(x1 - x0) >= abs(y1 - y0)
        along = np.linspace(0, 1, n + 1)
        off = np.arange(-reach, reach + 1)
        xs = (x0 + (x1 - x0) * along)[:, None] + (0 if flat else off)
        ys = (y0 + (y1 - y0) * along)[:, None] + (off if flat else 0)
        ink = nd.map_coordinates(soft, np.broadcast_arrays(ys, xs), order=1)
        cost = 1 - np.clip(ink / .22, 0, 1) + .012 * np.abs(off)
        best, back = cost[0], []
        for row in cost[1:]:
            near = np.pad(best, 1, constant_values=1e9)
            ways = np.stack([near[:-2] + .15, near[1:-1], near[2:] + .15])
            pick = ways.argmin(0)
            back.append(pick)
            best = ways[pick, np.arange(len(off))] + row
        at = int(best.argmin())
        trail = [at]
        for pick in reversed(back):
            at += int(pick[at]) - 1
            trail.append(at)
        d = np.array(trail[::-1]) - reach
        side = np.stack([x0 + (x1 - x0) * along + (0 if flat else d), y0 + (y1 - y0) * along + (d if flat else 0)], 1)
        keep = list(range(0, len(side), 6))
        if keep[-1] != len(side) - 1:
            keep.append(len(side) - 1)
        path += side[keep].tolist()
    h, w = k.shape
    return [[round(min(max(x, 0), w), 1), round(min(max(y, 0), h), 1)] for x, y in path]


def pressed(k, inside):
    """How dark this panel's pencil is, as (where a mark starts, where it's full ink): some panels were drawn hard,
    some barely, and what shows through from the back of the page is always the faintest thing there."""
    ink = k[inside & (k > .07)]
    dark = float(np.percentile(ink, 85)) if len(ink) > 50 else .3
    lo = min(max(.4 * dark, .075), .19)
    return round(lo, 3), round(max(lo * 2.1, lo + .1), 3)


def number(k, inside, border=None, ink_from=.085):
    """Every mark inside: an array with each mark's number (1 up, top to bottom) at its pixels, 0 elsewhere."""
    ink = (k > ink_from) & inside
    if border is not None:
        ink &= ~border
    # A pencil line that skips a pixel is still one line
    joined = nd.binary_closing(np.pad(ink, 2), np.ones((3, 3)))[2:-2, 2:-2] & inside | ink
    lab, n = nd.label(joined, np.ones((3, 3)))
    if not n:
        return lab
    size = np.bincount(lab.ravel(), minlength=n + 1)
    big = np.nonzero(size >= CRUMB)[0]
    big = big[big > 0]
    keep = np.zeros(n + 1, int)
    keep[big] = np.arange(1, len(big) + 1)
    out = keep[lab]
    # The crumbs go to whatever is nearest, if it's near
    far, (iy, ix) = nd.distance_transform_edt(out == 0, return_indices=True)
    crumb = (lab > 0) & (out == 0) & (far < 7)
    out[crumb] = out[iy, ix][crumb]
    return out


def area(text, marks, x0, y0, border=None):
    """The pixels a spec's text names, given the panel's numbered marks and where their corner is on the page:
    "12 14-16" are marks, "12/300,200,340,260" the part of mark 12 in a box, "/300,200,340,260" everything in a box
    (more than four numbers are the corners of a shape), "!12" takes a mark away again. Marks are widened to the space nearest them, so their soft edges come
    along, but never onto the panel's border: that only goes to a piece whose box says so."""
    far, (iy, ix) = nd.distance_transform_edt(marks == 0, return_indices=True)
    near = np.where(far < 5, marks[iy, ix], 0)
    if border is not None:
        near[nd.binary_dilation(border, iterations=1)] = 0
    out = np.zeros(marks.shape, bool)
    top = marks.max()
    for bit in text.split():
        m = re.fullmatch(r'(!?)(?:(\d+)(?:-(\d+))?)?(?:/([\d.,]+))?', bit)
        if not m or not (m[2] or m[4]):
            raise SystemExit(f'"{bit}" is not a mark, a range of them or a box')
        part = np.ones(marks.shape, bool)
        if m[2]:
            a, b = int(m[2]), int(m[3] or m[2])
            if not 0 < a <= b <= top:
                raise SystemExit(f'"{bit}": the marks here go from 1 to {top}')
            part &= (near >= a) & (near <= b)
        if m[4]:
            c = [float(v) for v in m[4].split(',')]
            if len(c) == 4:
                c = [c[0], c[1], c[2], c[1], c[2], c[3], c[0], c[3]]
            im = Image.new('L', (marks.shape[1], marks.shape[0]))
            ImageDraw.Draw(im).polygon([(x - x0, y - y0) for x, y in zip(c[::2], c[1::2])], fill=255)
            part &= np.asarray(im) > 0
        out = out & ~part if m[1] else out | part
    return out


def grown(mask, scale):
    """A scan-sized mask at the size pieces are cut at."""
    h, w = mask.shape
    return np.asarray(Image.fromarray(mask.astype('uint8') * 255).resize((round(w * scale), round(h * scale)), Image.BILINEAR)) > 127
