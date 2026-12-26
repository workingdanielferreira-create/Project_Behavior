#!/bin/bash
# Fills in the hurt / death / dead / attack clips of the Wild world creatures (README in this folder).
#   ./make.sh [creature ...]   (all 18 when none given). A creature keeps the model's OWN hurt / death / attack listed in OWN_*;
#   the others are made from the key poses in specs.js (there named hit / die / attack). Its own death is re-baked only to keep its lowest point
#   on the floor; dead (lying still) is always made: the last frame of its death. Needs a web server on the repo root (python3 -m http.server 8123, or PORT), node with playwright,
#   and `npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions` in this folder.
# Output: work/glb/<creature>.glb (copy them to v3/assets/creatures when they pass the review).
cd "$(dirname "$0")"
ALL="goblin elk elephant rabbit helldrake spider blightqueen wasp titanoboa slime demon zombie mushroom troll smallfry treemonster skeleton skeleton_boss"
LIST=${@:-$ALL}
mkdir -p work/glb work/out
# the model's own clips that are kept (review round 6, 2026-12-26: the rest of them are replaced by ours, which read better in the game)
OWN_HURT=" slime skeleton skeleton_boss "
OWN_DEATH=" elk slime goblin wasp troll skeleton skeleton_boss "
OWN_ATTACK=" demon zombie mushroom treemonster skeleton_boss "
one(){ c=$1; cp ../../assets/creatures/$c.glb work/glb/; have=",$(node clips.mjs work/glb/$c.glb),"; W=""; SD=""
  [[ $OWN_HURT == *" $c "* && $have == *,hurt,* ]] || W="$W,hit"
  [[ $OWN_DEATH == *" $c "* && $have == *,death,* ]] && SD=1; W="$W,die"
  [[ $OWN_ATTACK == *" $c "* && $have == *,attack,* ]] || W="$W,attack"; W="${W#,},dead"
  SRC_DIE=$SD node gen_run.js $c $W json 2>&1 | grep -v GL | tr '\n' ' '; echo "($c makes: $W)"
  python3 -c "
import json;f='work/out/$c.clips.json';j=json.load(open(f));C=j['clips'];keep={'hit':'hurt','die':'death','attack':'attack','dead':'dead'}
j['clips']={keep[k]:v for k,v in C.items() if k in keep and k in '$W'.split(',')};json.dump(j,open(f,'w'))"
  node inject.mjs work/glb/$c.glb work/out/$c.clips.json >/dev/null; echo "$c: $(node clips.mjs work/glb/$c.glb)"; }
n=0; for c in $LIST; do one $c & n=$((n+1)); if ((n%4==0)); then wait; fi; done; wait
