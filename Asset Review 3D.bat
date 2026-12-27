@echo off
rem Opens Asset Review 3D (V3): a quick card game to judge every model of one category (creatures, fighters, weapons,
rem bodies, parts, wardrobe, environment kits), one thing at a time (its look, or one move such as every creature's death).
rem It deals what is new or changed since you last judged it; Needs work verdicts become a to-do list for Claude
rem (characters\review\review_todo.md). First it lists the models (v3\tools\review_manifest.py): the first run reads
rem every model once (under a minute), after that it only reads what changed.
rem It opens in the game's own window profile with --allow-file-access-from-files, so it can read the models from disk.
setlocal
set "HERE=%~dp0v3\"
set "PAGE=%HERE%tools\assetreview3d.html"
set "URL=file:///%PAGE:\=/%"
set "PROFILE=%HERE%.window-profile"

set "PY=%~dp0python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" "%HERE%tools\review_manifest.py"
if errorlevel 1 echo Could not list the models - the review uses the last list.

set "BROWSER="
for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do if not defined BROWSER if exist %%B set "BROWSER=%%~B"

if not defined BROWSER (
  start "" "%PAGE%"
  goto :eof
)
start "" "%BROWSER%" --app="%URL%" --user-data-dir="%PROFILE%" --window-size=1600,900 --allow-file-access-from-files --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required
endlocal
