@echo off
rem Opens Character Studio 3D (V3): make and customise characters from the CC0 base bodies, outfit parts, hair and
rem weapons in characters\ (body sliders, parts, colours, weapons, randomise, undo), previewed with the game's own clips.
rem Pick the characters folder once (remembered). Save writes characters\<name>\<name>.char3d.json;
rem "Export for Claude" writes <name>.claude.md + <name>.claude.png (attach both to a Claude chat).
start "" msedge "%~dp0v3\tools\charstudio3d.html" 2>nul || start "" "%~dp0v3\tools\charstudio3d.html"
