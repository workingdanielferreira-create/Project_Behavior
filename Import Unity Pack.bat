@echo off
rem Unity animation pack (.unitypackage with FBX clips on the UE mannequin skeleton) -> a Rig Forge 3D move pack
rem (v3\tools\unity_pack.py, README "Unity animation packs"). Drag the .unitypackage onto this file, or run it and paste its path.
rem Needs Blender (any 4.x / 5.x): found on PATH or %%BLENDER%%, or typed below. Same result as the Dual Sword pack:
rem characters\ual_swordsman\packs\<Name>.glb, listed in Rig Forge 3D as "Pack · <Name>". Combat clips only by default;
rem extra options: --all (every clip)   --reconvert (unpack + convert again)   --check
cd /d "%~dp0"
set "PACK=%~1"
if "%PACK%"=="" set /p "PACK=.unitypackage file: "
set "PACK=%PACK:"=%"
set /p "NAME=Pack name (Enter = Katana): "
if "%NAME%"=="" set "NAME=Katana"
set "BL="
if "%BLENDER%"=="" where blender >nul 2>nul || set /p "BL=blender.exe path (Enter = none): "
if not "%BL%"=="" set "BLENDER=%BL:"=%"
set /p "OPTS=Extra options (Enter = none): "
if exist "%~dp0python.exe" ("%~dp0python.exe" "%~dp0v3\tools\unity_pack.py" all "%PACK%" "%NAME%" %OPTS%) else (python "%~dp0v3\tools\unity_pack.py" all "%PACK%" "%NAME%" %OPTS%)
pause
