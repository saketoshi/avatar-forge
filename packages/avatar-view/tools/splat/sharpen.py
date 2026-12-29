#!/usr/bin/env python3
"""Put the detail of the picture back on the front of the 3D animal.

  python sharpen.py animal.ply animal_in.png sharp.ply     # animal_in.png: the cut-out on black that make_splat.py writes

The generated Gaussians have the right shape but painted-looking fur. This finds the camera from which they match the
picture, then lays small Gaussians with the picture's own pixels on the surface that camera sees. Where the surface turns
away, the picture knows nothing and the generated fur stays.
"""
import math, sys, time
import numpy as np
from PIL import Image
from scipy import ndimage, optimize
from make_pack import read_ply, turn

SPAN = 0.55  # tangent of half the view

def canonical(p):
    return np.stack([p['x'], p['y'], p['z']], 1) @ (turn(-90, 'y') @ np.diag([1.0, -1, -1])).T

def project(xyz, q):
    yaw, pitch, roll, near, tx, ty, zoom = q
    r = math.radians(roll); c, s = math.cos(r), math.sin(r)
    v = xyz @ (np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ turn(pitch, 'x') @ turn(yaw, 'y')).T
    d = 1 / max(near, 0.02); k = zoom * d / (d - v[:, 2])
    return v[:, 0] * k + tx, -v[:, 1] * k + ty, v[:, 2]

def splash(xyz, rgb, q, S):
    """A quick picture made of dots: front-most colour, coverage and depth."""
    u, v, z = project(xyz, q); x = ((u * 0.5 + 0.5) * S).astype(int); y = ((v * 0.5 + 0.5) * S).astype(int)
    ok = (x >= 0) & (x < S) & (y >= 0) & (y < S); o = np.argsort(z[ok]); i = (y[ok] * S + x[ok])[o]
    pic = np.zeros((S * S, 3)); cover = np.zeros(S * S); deep = np.full(S * S, np.nan)
    pic[i] = rgb[ok][o]; cover[i] = 1; deep[i] = z[ok][o]
    return pic.reshape(S, S, 3), cover.reshape(S, S), deep.reshape(S, S)

def main(ply, cut, out):
    t0 = time.time(); p = read_ply(ply); xyz = canonical(p)
    rgb = np.clip(0.28209479177387814 * np.stack([p[f'f_dc_{i}'] for i in range(3)], 1) + 0.5, 0, 1)
    solid = 1 / (1 + np.exp(-p['opacity'])) > 0.4
    photo = np.asarray(Image.open(cut).convert('RGB'), float) / 255
    mask = ndimage.binary_opening(ndimage.binary_fill_holes(photo.max(2) > 0.03), iterations=2)
    lab, n = ndimage.label(mask); mask = lab == 1 + np.argmax(ndimage.sum(mask, lab, range(1, n + 1)))
    X, C = xyz[solid], rgb[solid]
    def target(S):
        k = photo.shape[0] // S; f = lambda a: a[:S * k, :S * k].reshape(S, k, S, k, *a.shape[2:]).mean((1, 3))
        return f(photo * mask[..., None]), f(mask.astype(float))
    def loss(q, S, P, M, idx):
        pic, cover, _ = splash(X[idx], C[idx], q, S); cover = ndimage.binary_closing(cover > 0, iterations=1).astype(float)
        return np.abs(cover - M).mean() * 3 + (np.abs(ndimage.gaussian_filter(pic, (1, 1, 0)) - ndimage.gaussian_filter(P, (1, 1, 0))).mean(2) * M * cover).sum() / M.sum()
    ys, xs = np.nonzero(mask); S0 = photo.shape[0]; h = (ys.max() - ys.min()) / S0 * 2
    zoom = h / (np.percentile(X[:, 1], 99.5) - np.percentile(X[:, 1], 0.5))
    q = np.array([0, 0, 0, 0.35, (xs.min() + xs.max()) / S0 - 1, (ys.min() + ys.max()) / S0 - 1, zoom]); step = np.array([8, 8, 3, 0.15, 0.04, 0.04, 0.05])
    g = np.random.default_rng(0)
    for S, m, many in ((64, 15000, 240), (128, 40000, 160)):
        P, M = target(S); idx = g.choice(len(X), min(m, len(X)), replace=False)
        starts = [q] if S > 64 else [q + [y, a, 0, 0, 0, 0, 0] for y in (-15, 0, 15) for a in (-12, 8)]
        best = min((optimize.minimize(loss, s, (S, P, M, idx), method='Nelder-Mead', options=dict(maxfev=many, initial_simplex=np.vstack([s, s + np.diag(step)]))) for s in starts), key=lambda r: r.fun)
        q = best.x; step = step / 3
    print('camera', q.round(3), 'mismatch', round(best.fun, 4), f'{time.time() - t0:.1f}s')

    # the surface that camera sees
    S = 512; u, v, z = project(X, q); _, cover, deep = splash(X, C, q, S)
    deep = np.where(np.isnan(deep), -9, deep); front = ndimage.maximum_filter(deep, 5); front = ndimage.median_filter(front, 5)
    front = np.where(front < -5, np.nan, front); w = ~np.isnan(front)
    smooth = ndimage.gaussian_filter(np.where(w, front, 0), 1.6) / np.maximum(ndimage.gaussian_filter(w.astype(float), 1.6), 1e-3)
    gy, gx = np.gradient(smooth, 2 / S / q[6])
    facing = 1 / np.sqrt(1 + gx ** 2 + gy ** 2)
    inside = ndimage.distance_transform_edt(ndimage.zoom(mask.astype(float), S / S0, order=1) > 0.6) / S
    trust = np.clip((facing - 0.3) / 0.3, 0, 1) * np.clip((inside - 0.012) / 0.014, 0, 1) * w
    N = 420  # dots across the picture
    a = (np.arange(N) + 0.5) / N; U, V = np.meshgrid(a, a); at = lambda m, o=1: ndimage.map_coordinates(m, [V.ravel() * m.shape[0] - .5, U.ravel() * m.shape[1] - .5], order=o, mode='nearest')
    k = at(np.nan_to_num(trust)); use = k > 0.15
    zz = at(np.nan_to_num(smooth))[use] + 0.004
    colour = np.stack([at(ndimage.gaussian_filter(photo[..., c], 0.5))[use] for c in range(3)], 1)
    yaw, pitch, roll, near, tx, ty, zm = q; d = 1 / max(near, 0.02); kk = zm * d / (d - zz)
    P3 = np.stack([(U.ravel()[use] * 2 - 1 - tx) / kk, -(V.ravel()[use] * 2 - 1 - ty) / kk, zz], 1)
    r = math.radians(roll); c, s = math.cos(r), math.sin(r); R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ turn(pitch, 'x') @ turn(yaw, 'y')
    back = (turn(-90, 'y') @ np.diag([1.0, -1, -1])); world = P3 @ R @ back
    dot = 2 / N / zm * 0.62; n = len(world); alpha = np.clip(k[use] * 0.97, 0.02, 0.97)
    new = {name: np.zeros(n) for name in p}
    new['x'], new['y'], new['z'] = world.T
    for i in range(3): new[f'f_dc_{i}'] = (colour[:, i] - 0.5) / 0.28209479177387814; new[f'scale_{i}'] = np.full(n, math.log(dot))
    new['opacity'] = np.log(alpha / (1 - alpha)); new['rot_0'] = np.ones(n)
    # generated Gaussians that poke through the new layer would show as grey spots
    u, v, z = project(xyz, q); where = [(v * 0.5 + 0.5) * S - .5, (u * 0.5 + 0.5) * S - .5]; see = lambda m: ndimage.map_coordinates(np.nan_to_num(m), where, order=1)
    own = (see(trust) < 0.6) | (z < see(smooth) - 0.001) | (z > see(smooth) + 0.06); p = {m: a[own] for m, a in p.items()}
    # the outline caught light from the picture's background: give it the colour of the fur just behind or beside it
    q3 = np.stack([p['x'], p['y'], p['z']], 1); tone = rgb[own]; u, v, z = project(canonical(p), q)
    where = [(v * 0.5 + 0.5) * S - .5, (u * 0.5 + 0.5) * S - .5]; rim = see(inside) < 0.03
    from scipy.spatial import cKDTree
    good = np.flatnonzero(~rim & (p['opacity'] > 0)); near = cKDTree(q3[good]).query(q3[rim], k=24)[1]
    calm = np.median(tone[good][near], axis=1); off = np.clip((tone[rim].mean(1) - calm.mean(1) - 0.06) / 0.12, 0, 1)[:, None]
    fixed = tone.copy(); fixed[rim] = tone[rim] * (1 - off) + calm * off
    for i in range(3): p[f'f_dc_{i}'] = (fixed[:, i] - 0.5) / 0.28209479177387814
    names = list(p); rows = np.concatenate([np.stack([p[m] for m in names], 1), np.stack([new[m] for m in names], 1)]).astype('<f4')
    head = 'ply\nformat binary_little_endian 1.0\nelement vertex %d\n%send_header\n' % (len(rows), ''.join(f'property float {m}\n' for m in names))
    open(out, 'wb').write(head.encode() + rows.tobytes()); print(out, len(p['x']), '+', n, f'{time.time() - t0:.1f}s')

if __name__ == '__main__': main(*sys.argv[1:4])
