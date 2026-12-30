#!/usr/bin/env python3
"""Turn a 3D Gaussian .ply of an animal and a few landmarks into a pack for renderer-splat.

  python make_pack.py animal.ply -o pack.json                     # no landmarks: only to look at it
  python make_pack.py animal.ply -o pack.json --marks marks.json  # with the rig

marks.json holds points on the front view that shot.mjs draws (0..1 from the left and top of the square picture):
  {"eyeL":[x,y],"eyeR":[x,y],"mouth":[x,y],"earL":[x,y],"earR":[x,y],"neck":[x,y],"chest":[x,y],
   "eyeSize":0.02,"mouthSize":[0.05,0.04],"earSize":0.09,"jaw":0.12,"mouthCurve":0.2}
L is the side on the left of the picture. mouthCurve: positive when the corners of the closed mouth are higher than its middle. An AI that can see the picture writes this file.
"""
import argparse, base64, json, math
import numpy as np
from scipy.spatial import cKDTree

FOV = 0.42  # the same as renderer-splat

def read_ply(path):
    raw = open(path, 'rb').read()
    end = raw.index(b'end_header\n') + 11
    names = [l.split()[2] for l in raw[:end].decode().splitlines() if l.startswith('property float')]
    a = np.frombuffer(raw[end:], '<f4').reshape(-1, len(names))
    return {n: a[:, i].astype(np.float64) for i, n in enumerate(names)}

def rotation(q):
    w, x, y, z = (q / np.linalg.norm(q, axis=1, keepdims=True)).T
    return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], 1).reshape(-1, 3, 3)

def turn(deg, axis):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]] if axis == 'y' else [[1, 0, 0], [0, c, -s], [0, s, c]])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ply'); ap.add_argument('-o', '--out', required=True); ap.add_argument('--marks')
    ap.add_argument('--yaw', type=float, default=0, help='degrees that make the animal face the viewer')
    ap.add_argument('--pitch', type=float, default=0, help='degrees that tip it forward; when it leans back, use the second number after "camera" that sharpen.py prints')
    ap.add_argument('--name', default=''); ap.add_argument('--license', default='')
    o = ap.parse_args()
    p = read_ply(o.ply)
    xyz = np.stack([p['x'], p['y'], p['z']], 1)
    alpha = 1 / (1 + np.exp(-p['opacity']))
    scale = np.exp(np.stack([p[f'scale_{i}'] for i in range(3)], 1))
    rgb = np.clip(0.28209479177387814 * np.stack([p[f'f_dc_{i}'] for i in range(3)], 1) + 0.5, 0, 1)
    R = rotation(np.stack([p[f'rot_{i}'] for i in range(4)], 1))
    keep = alpha > 0.08
    xyz, alpha, scale, rgb, R = xyz[keep], alpha[keep], scale[keep], rgb[keep], R[keep]
    M = turn(o.pitch, 'x') @ turn(o.yaw - 90, 'y') @ np.diag([1.0, -1, -1])  # TripoSplat writes y down, facing +x
    xyz = xyz @ M.T; R = M @ R
    lo, hi = np.percentile(xyz, [0.2, 99.8], axis=0)
    unit = 1 / (hi[1] - lo[1])
    xyz = (xyz - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) * unit; scale = scale * unit  # height 1, feet at 0
    # The generator guesses a dark, unlit back. Lift the sides that are much darker than the front, by at most 1.8 times.
    side = np.arctan2(xyz[:, 0] - np.median(xyz[:, 0]), xyz[:, 2] - np.median(xyz[:, 2])); solid = alpha > 0.3; light = rgb.mean(1)
    level = lambda a: np.average(light[solid], weights=np.exp((np.cos(side[solid] - a) - 1) * 6))
    angles = np.linspace(-np.pi, np.pi, 49); levels = np.array([level(a) for a in angles])
    gain = np.interp(side, angles, np.clip(0.8 * level(0) / levels, 1, 1.8)) - 1
    rgb = np.clip(rgb * (1 + gain * np.clip(1.2 - 2 * light, 0, 1))[:, None], 0, 1)
    cov = np.einsum('nij,nj,nkj->nik', R, scale ** 2, R)
    size = 1.3 * max(1, 0.72 * unit * np.hypot(hi[0] - lo[0], hi[2] - lo[2]))
    centre = [0, 0.47, 0]
    rig = dict(centre=centre, size=size, neck=[0, 9, 0], neckRange=[9, 10, 0, 0], eyeL=[9, 9, 9], eyeR=[9, 9, 9], 
               mouth=[9, 9, 9], earL=[9, 9, 9], earR=[9, 9, 9], eyeSize=[1, 1, 1], mouthSize=[1, 1, 1], earSize=0.01)
    flag = np.zeros(len(xyz), np.uint32)
    if o.marks:
        k = json.load(open(o.marks)); dist = size / (2 * math.tan(FOV / 2))
        solid = alpha > 0.3
        def lift(m, r=0.012, q=90):
            """The point of the front surface under a mark, through the same camera as the front view."""
            sx, sy = (m[0] - 0.5) * size / dist, (0.5 - m[1]) * size / dist
            d = dist - xyz[:, 2]
            hit = solid & (np.hypot(xyz[:, 0] - sx * d, xyz[:, 1] - centre[1] - sy * d) < r) & (xyz[:, 2] > -0.6)
            z = np.percentile(xyz[hit, 2], q)
            return [sx * (dist - z), centre[1] + sy * (dist - z), z]
        eL, eR, mo = lift(k['eyeL']), lift(k['eyeR']), lift(k['mouth'])
        es = k.get('eyeSize', 0.022); ms = k.get('mouthSize', [0.05, 0.04])
        g = np.random.default_rng(1)
        for part, e in ((2, eL), (3, eR)):  # each Gaussian of the eye also carries the colour of the fur around it, for the lid
            r = np.linalg.norm((xyz - e)[:, :2], axis=1) / es; near = abs(xyz[:, 2] - e[2]) < es * 3
            eye = np.flatnonzero(near & (r < 1.5)); ring = np.flatnonzero(near & solid & (r > 1.35) & (r < 2.1) & (xyz[:, 2] > e[2] - es * 1.5) & (xyz[:, 1] < e[1] + es * 0.4))
            w = 1 / (np.linalg.norm(xyz[eye, None, :2] - xyz[None, ring, :2], axis=2) / es + 0.15) ** 4
            skin = (w @ rgb[ring]) / w.sum(1, keepdims=True) 
            # and its texture: hairs mirrored from just outside the eye, taken from beside and below it
            d = (xyz[eye] - e)[:, :2] / es; far = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6; q = d / far * (1.5 + (1.5 - far) * 0.7)
            q[:, 1] = np.where(q[:, 1] > 0.4, -q[:, 1], q[:, 1]); hair = np.flatnonzero(near & solid & (r > 1.35) & (r < 2.8) & (xyz[:, 2] > e[2] - es * 2))
            skin = 0.5 * skin + 0.5 * rgb[hair[cKDTree((xyz[hair] - e)[:, :2] / es).query(q)[1]]]
            b = (np.clip(skin, 0, 1) * 255).astype(np.uint32); flag[eye] = part | b[:, 0] << 8 | b[:, 1] << 16 | b[:, 2] << 24
        neck = lift(k['neck'], q=50); chest = lift(k['chest'], q=50)
        neck[2] = float(np.median(xyz[solid & (abs(xyz[:, 1] - neck[1]) < 0.03), 2]))
        rig.update(eyeL=eL, eyeR=eR, mouth=mo, eyeSize=[es, es, es * 2.4], mouthSize=[ms[0], ms[1], k.get('jaw', ms[0] * 2.4)],
                   neck=neck, neckRange=[chest[1], neck[1] + (neck[1] - chest[1]) * 0.6, k.get('chin', 0.35), 0.02],
                   earL=lift(k['earL'], q=50), earR=lift(k['earR'], q=50), earSize=k.get('earSize', 0.09), mouthCurve=k.get('mouthCurve', 0.2))
        # the inside of the mouth: x is real, y runs 0..1 from the upper to the lower lip, and the shader stretches it over the gap
        a, b = np.meshgrid(np.linspace(-1, 1, 44), np.linspace(0, 1, 26)); t = np.c_[a.ravel(), b.ravel(), g.uniform(-1, 1, a.size)]
        depth = k.get('mouthDepth', 0.25)
        pos = np.stack([mo[0] + t[:, 0] * ms[0] * 0.8, mo[1] + t[:, 1] * ms[1], mo[2] - ms[0] * (depth + 0.5 * t[:, 0] ** 2 + 0.05 * t[:, 2])], 1)
        tongue = t[:, 1] > 0.5 + 1.1 * t[:, 0] ** 2
        col = np.where(tongue[:, None], [0.66, 0.33, 0.33], [0.14, 0.05, 0.05]) * (0.9 + 0.2 * g.random((len(t), 1)))
        xyz = np.vstack([xyz, pos]); alpha = np.r_[alpha, np.full(len(t), 0.95)]; rgb = np.vstack([rgb, col])
        cov = np.concatenate([cov, np.repeat((np.eye(3) * (ms[0] * 0.075) ** 2)[None], len(t), 0)]); flag = np.r_[flag, np.ones(len(t), np.uint32)]
    n = len(xyz); d = np.zeros((n, 8), np.uint32)
    d[:, :3] = xyz.astype('<f4').view(np.uint32)
    c = (np.clip(np.c_[rgb, alpha], 0, 1) * 255 + 0.5).astype(np.uint8); d[:, 3] = np.ascontiguousarray(c).view(np.uint32)[:, 0]
    half = lambda a, b: np.ascontiguousarray(np.stack([a, b], 1).astype('<f2')).view(np.uint32)[:, 0]
    K = 1024.0  # variances are tiny; the scale keeps half floats precise and the shader undoes it
    d[:, 4] = half(cov[:, 0, 0] * K, cov[:, 0, 1] * K); d[:, 5] = half(cov[:, 0, 2] * K, cov[:, 1, 1] * K); d[:, 6] = half(cov[:, 1, 2] * K, cov[:, 2, 2] * K); d[:, 7] = flag
    clean = lambda v: [round(float(x), 5) for x in v] if isinstance(v, (list, tuple, np.ndarray)) else round(float(v), 5)
    json.dump(dict(kind='splat', name=o.name, license=o.license, count=n, rig={a: clean(b) for a, b in rig.items()}, data=base64.b64encode(d.tobytes()).decode()), open(o.out, 'w'))
    print(o.out, n, 'gaussians', {a: clean(b) for a, b in rig.items()} if o.marks else '')

if __name__ == '__main__': main()
