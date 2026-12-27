@echo off
rem Opens Asset Studio 3D (V3): draw a loop along any model's surface to cut a part out of it (an arm, a leg, a head ...)
rem and save it as its own asset (characters\bases\cutouts), then put that part on any other model: its own part is cut
rem away along the same line, the seam is joined, and the result is saved as a new body (characters\bases\cutout_bases)
rem that Character Studio 3D, the other studios and the game can use.
start "" msedge "%~dp0v3\tools\assetstudio3d.html" 2>nul || start "" "%~dp0v3\tools\assetstudio3d.html"
