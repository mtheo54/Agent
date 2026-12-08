@echo off
rem La veille TikTok d'OMNIS : Chrome s'ouvre sans son (toi tu n'entends rien, lui entend les vidéos) et regarde TikTok.
rem Double-clique ce fichier (3 heures), ou : veille.bat 5   pour 5 heures. Pour l'arrêter : ferme cette fenêtre.
setlocal
cd /d "%~dp0"
set H=%1
if "%H%"=="" set H=3
set PY=python
where py >nul 2>nul && set PY=py -3
%PY% -c "import playwright, PIL, numpy" 2>nul
if errorlevel 1 (
  echo Premier lancement : installation de playwright, pillow et numpy...
  %PY% -m pip install --user playwright pillow numpy
  if errorlevel 1 goto err
)
%PY% -c "import faster_whisper" 2>nul
if errorlevel 1 echo Facultatif, pour qu'il comprenne ce qui est dit : %PY% -m pip install --user faster-whisper
rem Il prend Chrome s'il est installé, sinon le Chromium de Playwright (à télécharger une fois).
%PY% omnis_veille.py --heures %H%
if errorlevel 3 (
  %PY% -m playwright install chromium
  %PY% omnis_veille.py --heures %H%
)
goto :eof
:err
echo L'installation a échoué. Installe Python 3.10 ou plus récent (python.org), coche « Add to PATH », puis relance.
pause
