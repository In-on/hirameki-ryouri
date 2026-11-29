@echo off
rem Hirameki Ryouri: rebuilds the ingredient 3D models with Blender (public\models\ingredients\*.glb).
rem   Double-click            -> rebuild all ingredients (1-2 min)
rem   build-models.bat onion  -> rebuild only the listed ingredients
cd /d "%~dp0\..\.."
set "BLENDER="
for /d %%D in ("C:\Program Files\Blender Foundation\Blender *") do (
  if exist "%%D\blender.exe" set "BLENDER=%%D\blender.exe"
)
if not defined BLENDER (
  echo Blender was not found in "C:\Program Files\Blender Foundation".
  pause
  exit /b 1
)
echo Using %BLENDER%
"%BLENDER%" -b --factory-startup --python tools\blender\build_ingredients.py -- public\models\ingredients %* | findstr /C:"[OK]" /C:"[NG]" /C:"RESULT" /C:"Error"
echo.
echo Done. Reload the game page to see the new models.
pause
