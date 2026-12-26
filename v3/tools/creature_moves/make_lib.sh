#!/bin/bash
# Fills in the missing moves of the creature LIBRARY (creaturelib.gen.js): for each creature the clips its entry `lacks` (idle, walk, hurt, death,
# attack) are made from roles.js + lib.js; a death of its own is kept (only put on the floor); dead (lying still) is always made = the last frame of
# its death.   ./make_lib.sh [creature ...]  (all library creatures when none given). Same setup as make.sh; output work/glb/<creature>.glb.
cd "$(dirname "$0")"
LIST=${@:-$(node -e "global.CREATURES=new Proxy({},{get:(o,k)=>o[k]||(o[k]={})});const s=require('fs').readFileSync('../../js/creaturelib.gen.js','utf8');console.log([...s.matchAll(/^  (\w+):\{\"name\"/mg)].map(m=>m[1]).join(' '))")}
mkdir -p work/glb work/out
one(){ c=$1; cp ../../assets/creatures/$c.glb work/glb/
  L=$(node -e "global.CREATURES=new Proxy({},{get:(o,k)=>o[k]||(o[k]={})});eval(require('fs').readFileSync('../../js/creaturelib.gen.js','utf8'));console.log((CREATURES['$c'].lacks||[]).join(','))")
  have=",$(node clips.mjs work/glb/$c.glb),"; W=""; SD=""
  for x in ${L//,/ }; do case $x in hurt) W="$W,hit";; death) ;; *) W="$W,$x";; esac; done
  [[ ",$L," == *,death,* || $have != *,death,* ]] || SD=1; [[ " megawyvern " == *" $c "* ]] && SD=""; W="$W,die,dead"; W="${W#,}"   # own deaths that stay standing: made instead
  SRC_DIE=$SD node gen_run.js $c $W json 2>&1 | grep -v GL | tr '\n' ' ' | cut -c1-300; echo "($c makes: $W${SD:+, own death kept})"
  python3 -c "
import json;f='work/out/$c.clips.json';j=json.load(open(f));C=j['clips'];keep={'hit':'hurt','die':'death','attack':'attack','dead':'dead','idle':'idle','walk':'walk'}
j['clips']={keep[k]:v for k,v in C.items() if k in keep};json.dump(j,open(f,'w'))"
  node inject.mjs work/glb/$c.glb work/out/$c.clips.json >/dev/null; echo "$c: $(node clips.mjs work/glb/$c.glb)"; }
n=0; for c in $LIST; do one $c & n=$((n+1)); if ((n%4==0)); then wait; fi; done; wait
