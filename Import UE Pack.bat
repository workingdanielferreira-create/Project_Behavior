@echo off
rem Unreal animation pack (.uasset files) -> a Rig Forge 3D move pack (v3\tools\ue_pack.py, README "Unreal animation packs").
rem Drag the pack's folder onto this file, or run it and paste the folder path.
rem Needs UModel / UE Viewer: unzip it into v3\tools\umodel\ (so v3\tools\umodel\umodel.exe exists).
rem   (UE5 packs need no UModel: v3\tools\ue5_asset.py reads them directly.)
rem Writes characters\ual_swordsman\packs\<Name>.glb; Rig Forge 3D lists it as "Pack · <Name>".
rem Combat clips only by default (attacks, executions, blocks, dodges, hit reactions); extra options, e.g.
rem   --all  (every clip)   --game ue5.1  (the pack's UE5 copy)   --reconvert  (run UModel again)   --check
cd /d "%~dp0"
set "PACK=%~1"
if "%PACK%"=="" set /p "PACK=Pack folder (holds the .uasset files): "
set "PACK=%PACK:"=%"
set /p "NAME=Pack name (Enter = Dual_Sword): "
if "%NAME%"=="" set "NAME=Dual_Sword"
set /p "OPTS=Extra options (Enter = none): "
if exist "%~dp0python.exe" ("%~dp0python.exe" "%~dp0v3\tools\ue_pack.py" all "%PACK%" "%NAME%" %OPTS%) else (python "%~dp0v3\tools\ue_pack.py" all "%PACK%" "%NAME%" %OPTS%)
pause
