#!/usr/bin/env python3
"""Builds an illustration pack from a set of pictures that follow the naming used by the art threads.

  python3 tools/make_pack_from_set.py <dir> <prefix> <pack-name> [look name shown in the app]

<dir>/<prefix>_基準.png is the base, <prefix>_基準_透過.png the cutout, and the variants are
<prefix>_目閉じ / _口_あ / _口_い / _口_う / _口_え / _口_お / _喜び / _悲しみ / _怒り / _驚き (.png).
Variants that do not exist are skipped. Writes demo/packs/<pack-name>.manifest.json and runs build_illust_pack.py.
To swap the art of a character, put the new set in place (same picture size, pixel-aligned variants) and run this again.
"""
import json, os, subprocess, sys

ROLES = [('cutout', '基準_透過'), ('eyes_closed', '目閉じ'), ('mouth_aa', '口_あ'), ('mouth_ih', '口_い'), ('mouth_ou', '口_う'),
         ('mouth_ee', '口_え'), ('mouth_oh', '口_お'), ('expr_happy', '喜び'), ('expr_sad', '悲しみ'), ('expr_angry', '怒り'),
         ('expr_surprised', '驚き')]


def main():
    if len(sys.argv) not in (4, 5):
        raise SystemExit(__doc__)
    d, prefix, name = sys.argv[1:4]
    look = sys.argv[4] if len(sys.argv) == 5 else None
    here = os.path.dirname(os.path.abspath(__file__))
    packs = os.path.join(here, '..', 'demo', 'packs')
    roles = {'base': f'{prefix}_基準.png'}
    for role, suffix in ROLES:
        f = f'{prefix}_{suffix}.png'
        if os.path.isfile(os.path.join(d, f)):
            roles[role] = f
    if not os.path.isfile(os.path.join(d, roles['base'])):
        raise SystemExit(f'base picture not found: {os.path.join(d, roles["base"])}')
    man = os.path.join(packs, f'{name}.manifest.json')
    with open(man, 'w', encoding='utf-8') as fh:
        json.dump({'name': name, 'dir': os.path.abspath(d) + '/', 'roles': roles,
                   'meta': {'license': 'generated images; fictional character', **({'look': look} if look else {})}}, fh, ensure_ascii=False, indent=2)
    print('roles:', ', '.join(sorted(roles)))
    subprocess.run([sys.executable, os.path.join(here, 'build_illust_pack.py'), man, '-o', os.path.join(packs, f'{name}.js')], check=True)


if __name__ == '__main__':
    main()
