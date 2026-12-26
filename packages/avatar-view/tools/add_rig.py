#!/usr/bin/env python3
"""Adds a rig (body without head and arms, two arm pieces, a head mask) to an illustration pack.

  python3 tools/add_rig.py demo/packs/<name>.json <rig-spec.json> [--body <body_only_rgba.png>]

rig-spec.json, in picture pixels (screen sides: armScrL is the arm on the left of the picture):
  {"head": [[x,y],...],  (or "headImage": "head only.png", whose alpha is used instead)                       polygon around the head (face, hair, hat); the neck stays with the body
   "armScrL": {"poly": [[x,y],...], "shoulder": [x,y], "elbow": [x,y], "r": 30, "image": "optional separately painted arm.png"},
   "armScrR": {...}}       # or "mirror": <x of the symmetry axis> to mirror armScrL
--body is the picture of the body with head and arms removed and the hidden parts painted in (same size, cut out, RGBA).
Without it the body is the base picture with the head and arm polygons erased (holes show when the parts move: test only).
"""
import argparse, base64, io, json, os
from PIL import Image, ImageDraw, ImageFilter


def uri(im, lossless=True):
    b = io.BytesIO(); im.save(b, 'WEBP', lossless=lossless, quality=95)
    return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()


def mask(size, poly, blur=0.8):
    m = Image.new('L', (size[0] * 2, size[1] * 2), 0)
    ImageDraw.Draw(m).polygon([(x * 2, y * 2) for x, y in poly], fill=255)
    return m.resize(size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pack'); ap.add_argument('spec'); ap.add_argument('--body'); ap.add_argument('--parts', help='folder of the arm pictures named in the spec')
    a = ap.parse_args()
    pack = json.load(open(a.pack, encoding='utf-8'))
    spec = json.load(open(a.spec, encoding='utf-8'))
    base = Image.open(io.BytesIO(base64.b64decode(pack['base'].split(',', 1)[1]))).convert('RGBA')
    size = base.size
    if 'armScrR' not in spec and 'mirror' in spec:
        ax, L = spec['mirror'], spec['armScrL']
        flip = lambda p: [2 * ax - p[0], p[1]]
        spec['armScrR'] = {'poly': [flip(p) for p in L['poly']], 'shoulder': flip(L['shoulder']), 'elbow': flip(L['elbow']), 'r': L['r']}
    rig = {}
    if spec.get('headImage'):   # a separately cut head picture: its alpha is the head mask (cleaner than a polygon)
        hi = Image.open(os.path.join(a.parts or os.path.dirname(a.spec), spec['headImage'])).convert('RGBA')
        if hi.size != size: raise SystemExit('head picture size differs from the base')
        head_m = hi.getchannel('A')
    else:
        head_m = mask(size, spec['head'])
    hm = Image.new('RGBA', size, (255, 255, 255, 0)); hm.putalpha(head_m)
    rig['headMask'] = uri(hm)
    erased = Image.new('L', size, 0)
    erased.paste(255, (0, 0), head_m)
    for k in ('armScrL', 'armScrR'):
        s = spec[k]; m = mask(size, s['poly'])
        erased.paste(255, (0, 0), m)
        if s.get('image'):   # a separately painted arm (same canvas as the base); the polygon only says what to erase from the body
            part = Image.open(os.path.join(a.parts or os.path.dirname(a.spec), s['image'])).convert('RGBA')
            if part.size != size: raise SystemExit('arm picture size differs from the base')
        else:
            part = base.copy(); al = part.getchannel('A'); part.putalpha(Image.composite(al, Image.new('L', size, 0), m))
        box = part.getbbox()
        rig[k] = {'src': uri(part.crop(box)), 'x': box[0], 'y': box[1], 'shoulder': s['shoulder'], 'elbow': s['elbow'], 'r': s.get('r', 30)}
        if s.get('palm'):   # the same arm with an open palm, shown while the arm is raised (waving)
            pm = Image.open(os.path.join(a.parts or os.path.dirname(a.spec), s['palm'])).convert('RGBA')
            pb = pm.getbbox(); rig[k]['palm'] = {'src': uri(pm.crop(pb)), 'x': pb[0], 'y': pb[1]}
    if spec.get('headTurn'):   # whole-head pictures turned about 45 degrees: {"scrL": {"base": f, "closed": f, "aa": f}, "scrR": {...}}
        rig['headTurn'] = {}
        for side, files in spec['headTurn'].items():
            folder = a.parts or os.path.dirname(a.spec)
            if not os.path.isfile(os.path.join(folder, files.get('base', ''))): print('  turned head not found yet:', files.get('base')); continue
            rig['headTurn'][side] = {}
            for role, fn in files.items():
                if not os.path.isfile(os.path.join(folder, fn)): continue
                im = Image.open(os.path.join(folder, fn)).convert('RGBA')
                if im.size != size: raise SystemExit('turned head picture size differs from the base')
                bb = im.getbbox(); rig['headTurn'][side][role] = {'src': uri(im.crop(bb)), 'x': bb[0], 'y': bb[1]}
        if not rig['headTurn']: del rig['headTurn']
    if a.body:
        body = Image.open(a.body).convert('RGBA')
        if body.size != size: raise SystemExit('body picture size differs from the base')
        note = 'body: ' + os.path.basename(a.body)
    else:
        body = base.copy(); al = body.getchannel('A')
        body.putalpha(Image.composite(Image.new('L', size, 0), al, erased))
        note = 'body: base with head and arms erased (test only)'
    rig['body'] = uri(body)
    pack['rig'] = rig
    pack.setdefault('meta', {}).setdefault('notes', []).append(note)
    text = json.dumps(pack, ensure_ascii=False, indent=1)
    open(a.pack, 'w', encoding='utf-8').write(text + '\n')
    open(os.path.splitext(a.pack)[0] + '.js', 'w', encoding='utf-8').write('// Generated by tools/build_illust_pack.py and tools/add_rig.py. Do not edit.\nexport default ' + text + ';\n')
    print('rig added:', note)


if __name__ == '__main__':
    main()
