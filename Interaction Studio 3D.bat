@echo off
rem Opens Interaction Studio 3D (V3): place two or more characters in one environment, give each its own animations on a
rem timeline and let them hit, push and knock each other down by their meshes, weight and softness.
rem Pick the characters folder once (remembered). Save writes characters\scenes\<Scene>.glb: one animation per character,
rem listed under "Scenes" in Rig Forge, Rig Studio, Weight Studio, Character Studio and FX Studio 3D.
start "" msedge "%~dp0v3\tools\interactionstudio3d.html" 2>nul || start "" "%~dp0v3\tools\interactionstudio3d.html"
