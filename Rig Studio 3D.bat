@echo off
rem Opens Rig Studio 3D (V3): place the skeleton's joints inside a base body by hand (drag the anchors; their depth
rem centres itself in the body), mirror left / right, add the missing bones (fingers, toes, jaw, eyes), the face rig
rem and jiggle physics, test with the game's clips (skin weights are made in Weight Studio 3D). Save writes characters\bases\...\<Base>.rig.json beside the body's .glb;
rem Character Studio 3D and the game use it from then on (the .glb is never changed; Remove saved rig undoes it).
start "" msedge "%~dp0v3\tools\rigstudio3d.html" 2>nul || start "" "%~dp0v3\tools\rigstudio3d.html"
