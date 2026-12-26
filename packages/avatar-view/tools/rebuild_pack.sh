#!/bin/sh
# Builds a rigged illustration pack for one character from an art set that follows the agreed naming.
#   sh tools/rebuild_pack.sh <art dir> <file prefix> <pack name> [look name]
# Needs <prefix>_基準.png, _基準_透過.png, the face variants, <prefix>_体のみ.png (or _体のみ_透過.png), the arm and turned-head pictures.
# The part positions come from demo/packs/<pack name>.rig.json; when it does not exist it is copied from anime.rig.json
# (same pose and body size) with the file prefix replaced - check the shoulder and elbow points for a new character.
set -e
D=$1; P=$2; N=$3; LOOK=${4:-細い線のアニメ}
cd "$(dirname "$0")/.."
[ -f demo/packs/$N.rig.json ] || sed "s/\"1_/\"${P}_/g" demo/packs/anime.rig.json > demo/packs/$N.rig.json
python3 tools/make_pack_from_set.py "$D" "$P" "$N" "$LOOK" | grep -E "roles:|could not|Error" || true
if [ ! -f "$D/${P}_体のみ_透過.png" ] && [ -f "$D/${P}_体のみ.png" ]; then python3 tools/cut_white.py "$D/${P}_体のみ.png" "$D/${P}_体のみ_透過.png"; fi
if [ -f "$D/${P}_体のみ_透過.png" ]; then python3 tools/add_rig.py demo/packs/$N.json demo/packs/$N.rig.json --body "$D/${P}_体のみ_透過.png" --parts "$D"
else python3 tools/add_rig.py demo/packs/$N.json demo/packs/$N.rig.json --parts "$D"; fi
