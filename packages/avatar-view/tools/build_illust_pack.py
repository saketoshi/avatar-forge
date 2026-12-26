#!/usr/bin/env python3
"""Builds an illustration pack (demo/packs/<name>.js + .json) for src/renderer-illust.

Input: a JSON manifest {"name", "dir", "roles": {role: file}, "meta": {...}}; every role except
`base` is optional and files that do not exist are skipped with a warning. Roles can also be given
or overridden on the command line:  --role expr_angry=/path/angry.png

Roles: base, cutout, eyes_closed, eyes_half, mouth_closed, mouth_aa/ih/ou/ee/oh,
       expr_happy, expr_angry, expr_sad, expr_surprised.
All variant images must be pixel-aligned to the base. Needs PIL + numpy only.

Usage: python3 tools/build_illust_pack.py demo/packs/kansai-clerk.manifest.json -o demo/packs/kansai-clerk.js
"""
import argparse, base64, io, json, os, sys
import numpy as np
from PIL import Image, ImageFilter

THRESH = 40        # abs-diff threshold (max over RGB)
DENSITY_R = 4      # box radius used to keep only dense diff areas (drops regeneration noise on outlines)
DENSITY_MIN = 0.20
DILATE = 9         # max-filter size applied to the dense mask
FEATHER = 2.5      # gaussian radius of the patch alpha
PAD = 8
FIGURE_ALPHA = None  # alpha of the cut-out base, set in main()
MIN_AREA = 90      # a row-run of the dense mask smaller than this is noise

VISEMES = ['mouth_aa', 'mouth_ih', 'mouth_ou', 'mouth_ee', 'mouth_oh']
EXPRS = ['expr_happy', 'expr_angry', 'expr_sad', 'expr_surprised']


def load_rgb(path, size=None):
    im = Image.open(path).convert('RGB')
    if size and im.size != size:
        raise SystemExit(f'{path}: size {im.size} != base {size}')
    return im


def dense_mask(base, var):
    """Boolean mask of pixels that genuinely differ (dense areas of the thresholded diff)."""
    df = np.abs(np.asarray(var).astype(np.int16) - np.asarray(base).astype(np.int16)).max(2)
    raw = Image.fromarray(((df > THRESH) * 255).astype(np.uint8))
    dens = np.asarray(raw.filter(ImageFilter.BoxBlur(DENSITY_R))).astype(np.float32) / 255
    return dens > DENSITY_MIN


def runs(profile, gap, min_len=1):
    """Runs of non-zero entries in a 1-D profile, merging gaps <= gap. Returns [(start, end_inclusive)]."""
    out, s, last = [], None, None
    for i, v in enumerate(profile):
        if v > 0:
            if s is None: s = i
            elif i - last - 1 > gap:
                out.append((s, last)); s = i
            last = i
    if s is not None: out.append((s, last))
    return [r for r in out if r[1] - r[0] + 1 >= min_len]


def zones_of(mask, roi=None):
    """Row zones [(y0, y1, x0, x1, area)] of a dense mask, noise removed."""
    m = mask.copy()
    if roi:
        x0, y0, x1, y1 = roi
        keep = np.zeros_like(m); keep[y0:y1, x0:x1] = True; m &= keep
    out = []
    for (a, b) in runs(m.sum(1), 6):
        sub = m[a:b + 1]
        area = int(sub.sum())
        if area < MIN_AREA: continue
        cols = np.where(sub.sum(0) > 0)[0]
        out.append((a, b, int(cols[0]), int(cols[-1]), area))
    return out


def make_patch(base_im, var_im, mask, box):
    """RGBA patch: variant pixels with a feathered alpha of the dilated diff mask inside `box`."""
    W, H = base_im.size
    x0, y0, x1, y1 = box
    sel = np.zeros_like(mask); sel[y0:y1 + 1, x0:x1 + 1] = mask[y0:y1 + 1, x0:x1 + 1]
    a = Image.fromarray((sel * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(DILATE)).filter(ImageFilter.GaussianBlur(FEATHER))
    a = np.asarray(a).astype(np.float32) / 255
    a = np.clip(a * 1.6, 0, 1)  # solid core, soft rim
    ys, xs = np.where(a > 0.004)
    px0, px1 = max(0, min(xs.min(), x0) - PAD), min(W, max(xs.max(), x1) + PAD + 1)
    py0, py1 = max(0, min(ys.min(), y0) - PAD), min(H, max(ys.max(), y1) + PAD + 1)
    rgb = np.asarray(var_im)[py0:py1, px0:px1].astype(np.float32)
    # tone-match: regenerated variants drift slightly in flat colours; remove the mean drift measured
    # on the unchanged pixels around the patch so the feathered rim does not read as a lighter box
    ring = a[py0:py1, px0:px1] < 0.004
    if ring.sum() > 50:
        drift = (rgb - np.asarray(base_im)[py0:py1, px0:px1].astype(np.float32))[ring]
        drift = drift[np.abs(drift).max(1) < THRESH]
        if len(drift): rgb = rgb - np.median(drift, axis=0)
    rgb = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
    al = a[py0:py1, px0:px1] * 255
    if FIGURE_ALPHA is not None:  # never paint outside the figure (differences near ears / hair would leave a halo)
        al = np.minimum(al, FIGURE_ALPHA[py0:py1, px0:px1])
    al = (al + 0.5).astype(np.uint8)
    # fade to zero at the crop border so a patch can never show a hard rectangle
    im = Image.fromarray(np.dstack([rgb, al]), 'RGBA')
    return {'x': int(px0), 'y': int(py0), 'w': int(px1 - px0), 'h': int(py1 - py0), 'src': data_uri(im, lossless=True)}


def data_uri(im, lossless=False, quality=95):
    buf = io.BytesIO()
    if lossless: im.save(buf, 'WEBP', lossless=True, quality=100, method=6, exact=False)
    else: im.save(buf, 'WEBP', quality=quality, method=6, alpha_quality=100)
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('manifest', nargs='?')
    ap.add_argument('-o', '--out', required=True, help='output .js path (a .json twin is written next to it)')
    ap.add_argument('--role', action='append', default=[], help='role=path (overrides the manifest)')
    ap.add_argument('--name')
    ap.add_argument('--lossy-base', type=int, default=0, help='webp quality for the base (0 = lossless)')
    args = ap.parse_args()

    man = {'roles': {}, 'meta': {}}
    if args.manifest:
        with open(args.manifest, encoding='utf-8') as f: man.update(json.load(f))
    root = man.get('dir') or (os.path.dirname(os.path.abspath(args.manifest)) if args.manifest else '.')
    roles = {k: os.path.join(root, v) for k, v in man['roles'].items()}
    for r in args.role:
        k, v = r.split('=', 1); roles[k] = v
    name = args.name or man.get('name') or os.path.splitext(os.path.basename(args.out))[0]
    missing = [k for k, v in roles.items() if not os.path.isfile(v)]
    for k in missing:
        print(f'  skip {k}: {roles[k]} not found', file=sys.stderr); roles.pop(k)
    if 'base' not in roles: raise SystemExit('role "base" is required')

    base = load_rgb(roles['base']); W, H = base.size
    var = {k: load_rgb(v, (W, H)) for k, v in roles.items() if k not in ('base', 'cutout')}
    global FIGURE_ALPHA
    if 'cutout' in roles:
        ca = Image.open(roles['cutout']).convert('RGBA')
        if ca.size == (W, H): FIGURE_ALPHA = np.asarray(ca)[:, :, 3].astype(np.float32)
    masks = {k: dense_mask(base, v) for k, v in var.items()}

    # ---- reference zones: where are the eyes and the mouth?
    eye_zone = mouth_zone = None
    second = None
    if 'eyes_closed' in masks:
        z = sorted(zones_of(masks['eyes_closed']), key=lambda t: -t[4])[:2]
        if z: eye_zone = z[0]
        if len(z) == 2 and z[1][0] > z[0][1]: second = z[1]   # a base with an open mouth: the blink image also closes it
    # the clearest mouth evidence is an open-mouth variant; the blink image's second zone is only a fallback
    for k in ['mouth_aa', 'mouth_oh', 'mouth_closed'] + VISEMES + EXPRS:
        if mouth_zone is None and k in masks:
            z = [t for t in zones_of(masks[k]) if eye_zone is None or t[0] > eye_zone[1]]
            if z: mouth_zone = max(z, key=lambda t: t[4])
    if mouth_zone is None: mouth_zone = second
    if eye_zone is None and mouth_zone is None: raise SystemExit('could not find eye/mouth zones in any variant')
    if eye_zone is None:  # guess: eyes one mouth-width above
        mh = mouth_zone[3] - mouth_zone[2]
        eye_zone = (mouth_zone[0] - int(mh * 1.6), mouth_zone[0] - int(mh * 1.0), mouth_zone[2] - mh, mouth_zone[3] + mh, 0)
    if mouth_zone is None:
        d = eye_zone[3] - eye_zone[2]
        mouth_zone = (eye_zone[1] + int(d * 0.3), eye_zone[1] + int(d * 0.45), eye_zone[2] + d // 3, eye_zone[3] - d // 3, 0)
    split_y = (eye_zone[1] + mouth_zone[0]) // 2
    ew = eye_zone[3] - eye_zone[2]
    # face region of interest: anything outside is regeneration noise (hair / clothes outlines)
    roi = (max(0, eye_zone[2] - ew // 6), max(0, eye_zone[0] - (mouth_zone[0] - eye_zone[0]) // 2),
           min(W, eye_zone[3] + ew // 6), min(H, mouth_zone[1] + (mouth_zone[0] - eye_zone[1]) // 2))

    def zone_box(k, part):
        # Clip to the upper (brows/eyes) or lower (mouth) half of the face first, so stray differences that
        # bridge the two cannot merge them into one zone.
        y0, y1 = (roi[1], split_y + 1) if part == 'eyes' else (split_y + 1, roi[3])
        sub = masks[k][y0:y1, roi[0]:roi[2]]
        if int(sub.sum()) < MIN_AREA: return None
        rows = np.where(sub.sum(1) > 0)[0]; cols = np.where(sub.sum(0) > 0)[0]
        return (roi[0] + int(cols[0]), y0 + int(rows[0]), roi[0] + int(cols[-1]), y0 + int(rows[-1]))

    def roi_mask(k):
        m = np.zeros_like(masks[k]); m[roi[1]:roi[3], roi[0]:roi[2]] = masks[k][roi[1]:roi[3], roi[0]:roi[2]]; return m

    def patch(k, part):
        b = zone_box(k, part)
        return make_patch(base, var[k], roi_mask(k), b) if b else None

    layers, notes = {}, []
    def put(role, p, why=''):
        if p: layers[role] = p
        else: notes.append(f'{role}: no usable difference{why}')

    if 'eyes_closed' in var: put('eyes_closed', patch('eyes_closed', 'eyes'))
    if 'eyes_half' in var: put('eyes_half', patch('eyes_half', 'eyes'))
    if 'mouth_closed' in var: put('mouth_closed', patch('mouth_closed', 'mouth'))
    if 'mouth_closed' not in layers and 'eyes_closed' in var:
        put('mouth_closed', patch('eyes_closed', 'mouth'), ' (fallback from eyes_closed)')
    for k in VISEMES:
        if k in var: put(k, patch(k, 'mouth'), ' (same as base mouth: the base is used for this shape)')
    for k in EXPRS:
        if k not in var: continue
        e = {}
        be, mo = patch(k, 'eyes'), patch(k, 'mouth')
        if be: e['brows_eyes'] = be
        if mo: e['mouth'] = mo
        if e: layers[k] = e
        else: notes.append(f'{k}: no usable difference')

    # ---- landmarks
    em = masks.get('eyes_closed')
    ey = (eye_zone[0] + eye_zone[1]) / 2
    halves = []
    if em is not None:
        sub = em[eye_zone[0]:eye_zone[1] + 1]
        cr = sorted(runs(sub.sum(0), 4, 8), key=lambda r: r[0] - r[1])[:2]
        for (a, b) in sorted(cr):
            ys, xs = np.where(sub[:, a:b + 1])
            halves.append({'x': round(float(xs.mean()) + a, 1), 'y': round(float(ys.mean()) + eye_zone[0], 1), 'x0': int(a), 'x1': int(b)})
    if len(halves) < 2:
        halves = [{'x': eye_zone[2] + ew * 0.22, 'y': ey, 'x0': eye_zone[2], 'x1': eye_zone[2] + ew * 0.44},
                  {'x': eye_zone[3] - ew * 0.22, 'y': ey, 'x0': eye_zone[3] - ew * 0.44, 'x1': eye_zone[3]}]
    scr_l, scr_r = halves  # screen-left eye is the character's RIGHT eye
    eyes_y = (scr_l['y'] + scr_r['y']) / 2
    mouth = {'x': round((mouth_zone[2] + mouth_zone[3]) / 2, 1), 'y': round((mouth_zone[0] + mouth_zone[1]) / 2, 1)}
    d = mouth['y'] - eyes_y
    eye_dx = scr_r['x'] - scr_l['x']
    cx = (scr_l['x'] + scr_r['x']) / 2
    landmarks = {
        'eyeL': {'x': scr_r['x'], 'y': scr_r['y']}, 'eyeR': {'x': scr_l['x'], 'y': scr_l['y']},
        'eyeSplitX': round((scr_l['x1'] + scr_r['x0']) / 2, 1),
        'eyeHalfW': round(max(scr_l['x1'] - scr_l['x0'], scr_r['x1'] - scr_r['x0']) / 2, 1),
        'mouth': mouth,
        'chinY': round(mouth['y'] + 0.55 * d, 1), 'neckY': round(mouth['y'] + 0.95 * d, 1), 'shoulderY': round(mouth['y'] + 1.7 * d, 1),
        'faceRect': {'x': round(cx - eye_dx * 0.95, 1), 'y': round(eyes_y - d * 0.95, 1), 'w': round(eye_dx * 1.9, 1), 'h': round(d * 1.5 + d * 0.95, 1)},
    }

    # ---- base (cutout)
    if 'cutout' in roles:
        cut = Image.open(roles['cutout']).convert('RGBA')
        if cut.size != (W, H): raise SystemExit('cutout size differs from base')
        base_rgba = np.dstack([np.asarray(base), np.asarray(cut)[..., 3]])
    else:
        notes.append('cutout missing: base is opaque (the illustration background will show)')
        base_rgba = np.dstack([np.asarray(base), np.full((H, W), 255, np.uint8)])
    al = base_rgba[..., 3]
    ys, xs = np.where(al > 16)
    landmarks['figureRect'] = {'x': int(xs.min()), 'y': int(ys.min()), 'w': int(xs.max() - xs.min() + 1), 'h': int(ys.max() - ys.min() + 1)}
    head_rows = al[: int(landmarks['chinY'])]
    hx = np.where((head_rows > 16).sum(0) > 0)[0]
    landmarks['headRect'] = {'x': int(hx.min()), 'y': int(ys.min()), 'w': int(hx.max() - hx.min() + 1), 'h': int(landmarks['chinY'] - ys.min())}
    base_im = Image.fromarray(base_rgba, 'RGBA')
    base_uri = data_uri(base_im, lossless=not args.lossy_base, quality=args.lossy_base or 95)

    meta = dict(man.get('meta') or {})
    meta['sources'] = {k: os.path.basename(v) for k, v in roles.items()}
    meta['missing'] = missing
    meta['notes'] = notes
    meta['zones'] = {'eyes': list(map(int, eye_zone[:4])), 'mouth': list(map(int, mouth_zone[:4])), 'roi': list(map(int, roi))}
    pack = {'name': name, 'width': W, 'height': H, 'base': base_uri, 'layers': layers, 'landmarks': landmarks, 'meta': meta}

    out = args.out
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    body = json.dumps(pack, ensure_ascii=False, indent=1)
    with open(out, 'w', encoding='utf-8') as f:
        f.write('// Generated by tools/build_illust_pack.py. Do not edit.\nexport default ' + body + ';\n')
    with open(os.path.splitext(out)[0] + '.json', 'w', encoding='utf-8') as f: f.write(body + '\n')

    def sz(p): return len(p['src']) * 3 // 4
    print(f'pack {name}: {W}x{H}, {os.path.getsize(out) / 1024:.0f} KB js (base {len(base_uri) * 3 // 4 / 1024:.0f} KB)')
    for k, v in layers.items():
        if 'src' in v: print(f'  {k}: {v["x"]},{v["y"]} {v["w"]}x{v["h"]} {sz(v) / 1024:.1f} KB')
        else:
            for kk, p in v.items(): print(f'  {k}.{kk}: {p["x"]},{p["y"]} {p["w"]}x{p["h"]} {sz(p) / 1024:.1f} KB')
    print('  landmarks:', json.dumps(landmarks))
    print('  zones:', meta['zones'])
    for n in notes: print('  note:', n)
    if missing: print('  missing roles:', ', '.join(missing))


if __name__ == '__main__':
    main()
