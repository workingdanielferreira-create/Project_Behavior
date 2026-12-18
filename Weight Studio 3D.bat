@echo off
rem Opens Weight Studio 3D (V3): paint a base body's skin weights straight onto the model (one bone at a time,
rem Replace / Add / Subtract / Scale / Smooth brushes, value, strength, radius, falloff, locks, X-mirror, pose test),
rem auto / From Lucia weights and the jiggle skin coverage. Every skin weight setting lives here.
rem Save writes the weights into characters\bases\...\<Base>.rig.json beside the body's .glb; Rig Studio 3D,
rem Character Studio 3D, Rig Forge 3D and the game use them from then on (the .glb is never changed).
start "" msedge "%~dp0v3\tools\weightstudio3d.html" 2>nul || start "" "%~dp0v3\tools\weightstudio3d.html"
