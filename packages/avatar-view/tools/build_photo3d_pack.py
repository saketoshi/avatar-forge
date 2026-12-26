#!/usr/bin/env python3
"""Builds a photo-3D pack (demo/packs/<name>.photo3d.js + .json) for src/renderer-photo3d.

A photo-3D pack is one photo-like picture of a fictional person plus pictures of the same face with
other mouth shapes / closed eyes / expressions, all pixel-aligned. Face landmarks (MediaPipe Face
Landmarker, Apache-2.0) are detected on every picture; the renderer then morphs geometry *and* texture
between them on a shallow 3D relief of the face, so the mouth opens smoothly instead of switching drawings.

Manifest (JSON): {"name", "dir", "base": file, "targets": {"aa"|"oh"|"ih"|"blink"|"happy"|"sad": file},
                  "landmarker": path to face_landmarker.task, "meta": {...}}
Needs: pip install mediapipe scipy pillow numpy.  Usage: python3 tools/build_photo3d_pack.py manifest.json -o out.js
"""
import argparse, base64, io, json, os
import numpy as np
from PIL import Image
from scipy.spatial import Delaunay

OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
INNER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
TARGETS = ['happy', 'sad', 'aa', 'oh', 'ih', 'blink']   # order = texture units 1..6 in the renderer


def landmarks(det, path):
    import mediapipe as mp
    im = mp.Image.create_from_file(path)
    r = det.detect(im)
    if not r.face_landmarks: raise SystemExit(f'{path}: no face found')
    return np.array([[p.x * im.width, p.y * im.height, p.z * im.width] for p in r.face_landmarks[0]], np.float64)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def uri(im, quality=88):
    buf = io.BytesIO(); im.save(buf, 'WEBP', quality=quality, method=6)
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('manifest'); ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    man = json.load(open(a.manifest, encoding='utf8'))
    d = man.get('dir', os.path.dirname(a.manifest))
    from mediapipe.tasks import python as P
    from mediapipe.tasks.python import vision as V
    det = V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=P.BaseOptions(model_asset_path=man['landmarker']), num_faces=1))
    base_path = os.path.join(d, man['base'])
    base = Image.open(base_path).convert('RGB'); W, H = base.size
    L0 = landmarks(det, base_path)
    tg = {k: os.path.join(d, v) for k, v in man['targets'].items() if k in TARGETS and os.path.exists(os.path.join(d, v))}
    Lk = {k: landmarks(det, p) for k, p in tg.items()}
    n = len(L0)
    fw = np.linalg.norm(L0[454, :2] - L0[234, :2])            # face width, the unit of every radius below
    fc = L0[OVAL, :2].mean(0); chin = L0[152, :2]; mouth = (L0[13, :2] + L0[14, :2]) / 2
    eyeR, eyeL = (L0[33, :2] + L0[133, :2]) / 2, (L0[362, :2] + L0[263, :2]) / 2   # the person's own right / left

    # ---- vertices: landmarks, two rings around the face, a coarse grid over the rest of the picture
    ring1 = fc + (L0[OVAL, :2] - fc) * 1.16; ring2 = fc + (L0[OVAL, :2] - fc) * 1.42
    step = W / 16
    # linspace keeps the right and bottom edges in the grid for any picture size
    gx, gy = np.meshgrid(np.linspace(0, W, int(round(W / step)) + 1), np.linspace(0, H, int(np.ceil(H / step)) + 1))
    grid = np.stack([gx.ravel(), gy.ravel()], 1)
    rr = np.linalg.norm((grid - fc) / np.array([0.5 * fw * 1.6, 0.68 * fw * 1.55]), axis=1)
    grid = grid[rr > 1]
    extra = np.concatenate([ring1, ring2, grid])
    xy0 = np.concatenate([L0[:, :2], extra]); N = len(xy0)
    zc = -L0[:, 2]; zfar = zc[OVAL].min() - 0.05 * fw
    # The relief is kept for the middle of the face only and flattened towards the outline: the cheeks near the
    # silhouette are almost edge-on to the camera and would fold over themselves as soon as the head turns.
    rn = np.hypot((L0[:, 0] - fc[0]) / (0.5 * fw), (L0[:, 1] - fc[1]) / (0.68 * fw))
    zc = zfar + (zc - zfar) * 0.8 * (1 - sstep(0.5, 1.0, rn))
    z = np.concatenate([zc, np.full(len(extra), zfar)])

    # ---- triangulation on an open-mouth pose so the inside of the mouth gets its own triangles
    tri_xy = xy0.copy()
    open_k = 'aa' if 'aa' in Lk else next(iter(Lk))
    tri_xy[:n] = Lk[open_k][:, :2]
    tris = Delaunay(tri_xy).simplices
    inner = set(INNER)
    tri_inner = np.array([all(int(i) in inner for i in t) for t in tris])

    # ---- masks
    def ell(c, rx, ry_up, ry_dn):
        dxy = xy0 - c
        ry = np.where(dxy[:, 1] < 0, ry_up, ry_dn)
        return np.hypot(dxy[:, 0] / rx, dxy[:, 1] / ry)
    Mm = 1 - sstep(0.72, 1.12, ell(mouth, 0.40 * fw, 0.17 * fw, 0.50 * fw))
    MeL = 1 - sstep(0.75, 1.2, ell(eyeL, 0.17 * fw, 0.085 * fw, 0.10 * fw))
    MeR = 1 - sstep(0.75, 1.2, ell(eyeR, 0.17 * fw, 0.085 * fw, 0.10 * fw))
    Mf = np.concatenate([np.ones(n), np.full(len(ring1), 0.45), np.zeros(len(ring2) + len(grid))])
    Mm[n + len(ring1):] = 0; MeL[n:] = 0; MeR[n:] = 0
    headW = (1 - sstep(0.8, 1.3, ell(fc - [0, 0.12 * fw], 0.95 * fw, 1.0 * fw, 1.2 * fw))) * (1 - sstep(chin[1] + 0.04 * fw, chin[1] + 0.5 * fw, xy0[:, 1]))

    # ---- morph deltas (pixels); landmark noise below ~0.35 px is dropped
    deltas = {}
    for k, L in Lk.items():
        dd = np.zeros((N, 2)); dd[:n] = L[:, :2] - L0[:, :2]
        mag = np.linalg.norm(dd, axis=1, keepdims=True)
        dd *= sstep(0.35, 1.2, mag * 1024 / W)
        m = (MeL + MeR).clip(0, 1) if k == 'blink' else Mm if k in ('aa', 'oh', 'ih') else Mf
        deltas[k] = dd * m[:, None]

    # ---- textures: base whole, targets as one shared face crop
    pad = 0.16 * fw
    x0 = int(max(0, L0[:, 0].min() - pad)); x1 = int(min(W, L0[:, 0].max() + pad))
    y0 = int(max(0, L0[:, 1].min() - pad)); y1 = int(min(H, L0[:, 1].max() + pad * 1.6))
    crop = [x0, y0, x1 - x0, y1 - y0]
    tex = {k: uri(Image.open(p).convert('RGB').crop((x0, y0, x1, y1))) for k, p in tg.items()}

    r3 = lambda v: [round(float(x), 2) for x in np.asarray(v).ravel()]
    meta = dict(man.get('meta') or {}); meta['landmarks'] = 'MediaPipe Face Landmarker (Apache-2.0)'; meta['missing'] = [k for k in TARGETS if k not in tg]
    pack = {
        'kind': 'photo3d', 'name': man['name'], 'width': W, 'height': H, 'base': uri(base, 90), 'crop': crop, 'targets': tex,
        'mesh': {
            'xy': r3(xy0), 'z': r3(z), 'tris': [int(i) for i in tris.ravel()], 'inner': [int(b) for b in tri_inner],
            'masks': {'mouth': r3(Mm), 'eyeL': r3(MeL), 'eyeR': r3(MeR), 'face': r3(Mf), 'head': r3(headW)},
            'deltas': {k: r3(v) for k, v in deltas.items()},
        },
        'landmarks': {'faceWidth': round(float(fw), 1), 'faceCenter': r3(fc), 'chin': r3(chin), 'mouth': r3(mouth), 'eyeL': r3(eyeL), 'eyeR': r3(eyeR),
                      'pivot': r3([fc[0], chin[1] + 0.12 * fw, zfar - 0.30 * fw])},
        'meta': meta,
    }
    js = json.dumps(pack, ensure_ascii=False, separators=(',', ':'))
    open(os.path.splitext(a.out)[0] + '.json', 'w', encoding='utf8').write(js)
    open(a.out, 'w', encoding='utf8').write('// Generated by tools/build_photo3d_pack.py. Do not edit.\nexport default ' + js + ';\n')
    print(f"pack {man['name']}: {W}x{H}, {N} vertices, {len(tris)} triangles ({int(tri_inner.sum())} inside the mouth), {len(js) // 1024} KB, targets {list(tg)}, missing {meta['missing']}")


if __name__ == '__main__':
    main()
