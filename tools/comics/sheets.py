#!/usr/bin/env python3
"""Work sheets for cutting an episode: every panel big, with its border found, its marks numbered and a ruler around it.

    python3 tools/comics/sheets.py s1e2 <out folder>          # every panel
    python3 tools/comics/sheets.py s1e2 <out folder> 4 9      # just these
    python3 tools/comics/sheets.py s1e2 <out folder> pieces   # which piece took what, once "cut" is filled in (grey: the panel's)

Needs only PAGES and each scene's page and panel (rough corners) in tools/comics/<episode>.py.
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

import blobs
import cut

WIDE = 610
COLORS = [(200, 30, 45), (25, 90, 200), (20, 130, 60), (190, 90, 0), (130, 40, 170), (0, 130, 140), (170, 20, 110), (95, 95, 0)]


def draw_panel(args):
    episode, i, wide, pieces = args
    mod = cut.load(episode)
    scene = mod.SCENES[i]
    k = cut.page_ink(episode, mod, scene['page'])[0]
    marks, (x0, y0, x1, y1), pts, (lo, hi), border = cut.numbered(k, scene)
    names = [str(n) for n in range(1, marks.max() + 1)]
    if pieces:
        left, took, names = np.ones(marks.shape, bool), np.zeros(marks.shape, 'int32'), list(scene['cut'])
        for n, text in enumerate(scene['cut'].values(), 1):
            m = blobs.area(text, marks, x0, y0, border) & left
            left &= ~m
            took[m & (k[y0:y1, x0:x1] > lo * .8)] = n
        marks = took
    size = min(wide / (x1 - x0), 700 / (y1 - y0), 5)
    w, h = round((x1 - x0) * size), round((y1 - y0) * size)
    ink = np.asarray(Image.fromarray(k[y0:y1, x0:x1]).resize((w, h), Image.BICUBIC))
    ink = np.where(ink > lo * .8, np.clip((ink - lo * .5) / (hi - lo * .5), 0, 1), np.clip(ink - .05, 0, .12))[..., None]
    lab = np.asarray(Image.fromarray(marks.astype('int32')).resize((w, h), Image.NEAREST))
    far, (iy, ix) = nd.distance_transform_edt(lab == 0, return_indices=True)
    near = np.where(far < 4 * size, lab[iy, ix], 0)
    table = np.array([(150, 150, 150)] + [COLORS[n % len(COLORS)] for n in range(len(names))])
    im = Image.fromarray((255 * (1 - ink) + table[near] * ink).astype('uint8'))
    edge = 26
    out = Image.new('RGB', (w + edge, h + edge + 16), 'white')
    out.paste(im, (edge, edge + 16))
    d = ImageDraw.Draw(out)
    font, bold = ImageFont.load_default(12), ImageFont.load_default(14)
    at = lambda x, y: (edge + (x - x0) * size, edge + 16 + (y - y0) * size)
    d.line([at(*p) for p in pts + pts[:1]], fill=(255, 170, 60), width=1)
    step = 10 if size > 3.2 else 20
    for x in range(-(-x0 // step) * step, x1, step):
        px = at(x, 0)[0]
        d.line([px, edge + 10, px, edge + 16], fill='black')
        if x % (step * 2) == 0:
            d.text((px, edge + 9), str(x), fill='black', font=font, anchor='mb')
    for y in range(-(-y0 // step) * step, y1, step):
        py = at(0, y)[1]
        d.line([edge - 5, py, edge, py], fill='black')
        if y % (step * 2) == 0:
            d.text((edge - 6, py), str(y), fill='black', font=font, anchor='rm')
    d.text((2, 0), f'scene {i}  (page {scene["page"]}, {len(names)} {"pieces" if pieces else "marks"}, ink {lo}-{hi})', fill='black', font=bold)
    for n, spot in enumerate(nd.find_objects(marks), 1):
        if spot is None:
            print(f'scene {i}: nothing in "{names[n - 1]}"')
            continue
        ys, xs = np.nonzero(marks[spot] == n)
        j = int(np.argmin(xs + ys))
        px, py = at(x0 + spot[1].start + xs[j], y0 + spot[0].start + ys[j])
        d.text((px - 2, py - 2), names[n - 1], fill='black', font=font, anchor='rb', stroke_width=2, stroke_fill=(255, 246, 150))
    return out


def main():
    episode, folder, *only = sys.argv[1:]
    folder = Path(folder)
    pieces = 'pieces' in only
    only = [n for n in only if n != 'pieces']
    folder.mkdir(parents=True, exist_ok=True)
    mod = cut.load(episode)
    for n in {s['page'] for s in mod.SCENES}:
        cut.page_ink(episode, mod, n)
    which = [int(n) for n in only] or list(range(len(mod.SCENES)))
    with ProcessPoolExecutor() as pool:
        done = list(zip(which, pool.map(draw_panel, [(episode, i, WIDE, pieces) for i in which])))
    # Three columns to a sheet, as tall as a sheet can be read at
    sheets = []
    for i, im in done:
        if not sheets or min(c[1] for c in sheets[-1]) + im.height > 1480:
            sheets.append([[[], 0] for _ in range(3)])
        col = min(sheets[-1], key=lambda c: c[1])
        col[0].append((i, im))
        col[1] += im.height + 14
    for n, cols in enumerate(sheets):
        page = Image.new('RGB', ((WIDE + 40) * 3, max(c[1] for c in cols)), 'white')
        for x, (ims, _) in enumerate(cols):
            y = 0
            for _, im in ims:
                page.paste(im, (x * (WIDE + 40), y))
                y += im.height + 14
        name = folder / f'{episode}-{"pieces-" if pieces else ""}{n}.png'
        page.save(name)
        print(name, 'scenes', *sorted(i for c in cols for i, _ in c[0]))


if __name__ == '__main__':
    main()
