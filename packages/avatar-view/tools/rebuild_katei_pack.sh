#!/bin/sh
# Rebuilds the family-manga pack from whatever variants exist; uses a hand-made closed-eye image until the real one arrives.
A=/mnt/project-files/tool-research/anime-style/; T=/tmp/gen/katei; mkdir -p $T
cd /home/user/avatar-forge/packages/avatar-view
[ -f $T/cut.png ] || python3 -I /tmp/gen/cut.py "${A}B_立ち姿_基準.png" $T/cut.png $T/cut_check.jpg | tail -1
EC="${A}B_立ち姿_目閉じ.png"; [ -f "$EC" ] || EC=$T/closed.png
python3 - "$EC" <<'PY'
import json,sys,os
A='/mnt/project-files/tool-research/anime-style/'
r={'base':A+'B_立ち姿_基準.png','cutout':'/tmp/gen/katei/cut.png','eyes_closed':sys.argv[1]}
for k,n in [('mouth_aa','口_あ'),('mouth_ih','口_い'),('mouth_ou','口_う'),('mouth_ee','口_え'),('mouth_oh','口_お'),('expr_happy','喜び'),('expr_sad','悲しみ'),('expr_angry','怒り'),('expr_surprised','驚き')]:
    f=A+'B_立ち姿_'+n+'.png'
    if os.path.isfile(f): r[k]=f
json.dump({'name':'katei','dir':'/','roles':r,'meta':{'model':'FLUX.2 klein 4B (Apache-2.0), images by the tool research thread','license':'generated images; fictional character'}},open('demo/packs/katei.manifest.json','w'),ensure_ascii=False,indent=2)
print(sorted(r))
PY
python3 -I tools/build_illust_pack.py demo/packs/katei.manifest.json -o demo/packs/katei.js 2>&1 | grep -E "landmarks|missing|Error|Traceback|could not" | cut -c1-400
