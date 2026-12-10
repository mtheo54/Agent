@echo off
rem Les clips Veo d'OMNIS, faits avec ton abonnement Gemini dans un Chrome à part.
rem Première fois : veo.bat connexion   (connecte ce Chrome à ton compte Google, puis ferme-le)
rem Ensuite : double-clique ce fichier et laisse la fenêtre ouverte. Pour l'arrêter : ferme cette fenêtre.
setlocal
cd /d "%~dp0"
set PY=python
where py >nul 2>nul && set PY=py -3
%PY% -c "import playwright" 2>nul
if errorlevel 1 (
  echo Premier lancement : installation de playwright...
  %PY% -m pip install --user playwright
  if errorlevel 1 goto err
)
if /i "%1"=="connexion" (
  %PY% omnis_veo.py --connexion
  goto :eof
)
%PY% omnis_veo.py %*
goto :eof
:err
echo L'installation a échoué. Installe Python 3.10 ou plus récent (python.org), coche « Add to PATH », puis relance.
pause
