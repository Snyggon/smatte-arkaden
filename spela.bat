@echo off
REM Spela arkaden lokalt - dubbelklicka den har filen.
REM Kraver bara Python (som redan finns pa maskinen).
REM Samma monster som spela-widget.bat och spela-hitta-felet.bat i Smatte Ny.

cd /d "%~dp0"

REM Leta upp en ledig port sa tva korningar inte krockar.
set PORT=8765
netstat -ano | findstr ":%PORT% " >nul 2>&1 && set PORT=8766

echo.
echo   Talmasken startar pa http://localhost:%PORT%/
echo   Stang det har fonstret nar du spelat klart.
echo.

start "" "http://localhost:%PORT%/spel/talmasken/"
python -m http.server %PORT%
