#!/bin/sh
# Rebuilds the "anime" pack (decided style) from the art folder; uses the painted body-only picture when it exists.
D=${1:-/mnt/project-files/tool-research/anime-style/現代版/}
cd "$(dirname "$0")/.."
python3 tools/make_pack_from_set.py "$D" 1 anime "細い線のアニメ" | grep -E "roles:|could not|Error" 
if [ -f "$D/1_体のみ_透過.png" ]; then python3 tools/add_rig.py demo/packs/anime.json demo/packs/anime.rig.json --body "$D/1_体のみ_透過.png" --parts "$D"
else python3 tools/add_rig.py demo/packs/anime.json demo/packs/anime.rig.json --parts "$D"; fi
