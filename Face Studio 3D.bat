@echo off
rem Opens Face Studio 3D (V3): play, mix and time facial expressions on the model's real face bones (eye presets, mouth
rem presets, seven emotions, changing from one face to the next). Pick the characters folder once.
rem Save writes your own faces and chains into characters\faces3d.json (the body files are never changed).
start "" msedge "%~dp0v3\tools\facestudio3d.html" 2>nul || start "" "%~dp0v3\tools\facestudio3d.html"
