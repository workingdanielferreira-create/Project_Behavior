@echo off
rem Opens Monster Studio 3D (V3): every creature's rank, stats, levels, group, behaviour, places and spawn times.
rem Link the characters folder once (remembered); Save writes characters\monsters3d.json and a running Wild world shows it
rem a second later. Play opens the game right beside the monster.
rem It opens in the game's own window profile (like v3\run_v3.bat) with --allow-file-access-from-files, so the studio
rem and Play can read the models straight from disk.
setlocal
set "HERE=%~dp0v3\"
set "PAGE=%HERE%tools\monsterstudio3d.html"
set "URL=file:///%PAGE:\=/%"
set "PROFILE=%HERE%.window-profile"

rem Pack the characters, so Play starts with what the other studios last saved.
set "PY=%~dp0python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" "%HERE%tools\build_kits.py"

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
