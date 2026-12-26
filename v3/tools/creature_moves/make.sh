#!/bin/bash
# Bakes the hit / die / dead / attack clips of the Wild world creatures (v3/tools/creature_moves, README there).
#   ./make.sh [creature ...]   (all 18 when none given). Needs: a web server on the repo root (python3 -m http.server 8123),
#   node with playwright, and @gltf-transform/core + /extensions installed next to inject.mjs (npm i in this folder).
#   KAYKIT = the KayKit Character Pack Skeletons gltf folder (CC0) for the two skeletons' clips.
# Output: work/glb/<creature>.glb (copy them to v3/assets/creatures when they pass the review).
cd "$(dirname "$0")"
ALL="goblin elk elephant rabbit helldrake spider blightqueen wasp titanoboa slime demon zombie mushroom troll smallfry treemonster skeleton skeleton_boss"
LIST=${@:-$ALL}
mkdir -p work/glb work/out
for c in $LIST; do cp ../../assets/creatures/$c.glb work/glb/; done
KK=${KAYKIT:-/tmp/kk/KayKit-Character-Pack-Skeletons-1.0-main/addons/kaykit_character_pack_skeletons/Characters/gltf}
[[ " $LIST " == *" skeleton "* || " $LIST " == *" skeleton_boss "* ]] && { node inject.mjs work/glb/skeleton.glb - --from $KK/Skeleton_Minion.glb hit=Hit_A die=Death_A dead=Death_A_Pose attack=Unarmed_Melee_Attack_Punch_A >/dev/null; node inject.mjs work/glb/skeleton_boss.glb - --from $KK/Skeleton_Warrior.glb hit=Hit_A die=Death_A dead=Death_A_Pose attack=1H_Melee_Attack_Chop >/dev/null; }
one(){ c=$1; node gen_run.js $c hit,die,dead,attack json 2>&1 | grep -v GL | tr '\n' ' '; echo
  # zombie + mushroom attack with their own 'special' clip (creaturecast.js attack:'special')
  case $c in zombie|mushroom) python3 -c "
import json;f='work/out/$c.clips.json';j=json.load(open(f));j['clips'].pop('attack',None);json.dump(j,open(f,'w'))";; esac
  node inject.mjs work/glb/$c.glb work/out/$c.clips.json >/dev/null; }
n=0; for c in $LIST; do one $c & n=$((n+1)); if ((n%4==0)); then wait; fi; done; wait
