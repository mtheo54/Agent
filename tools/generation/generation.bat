@echo off
rem Les images et clips d'OMNIS, générés sur ton PC par ComfyUI (rien n'est envoyé chez Google).
rem Avant : lance ComfyUI. Ensuite double-clique ce fichier et laisse la fenêtre ouverte. Pour l'arrêter : ferme-la.
rem Un autre modèle : generation.bat --modele ton_modele.safetensors   ou   --workflow-image ton_workflow_api.json
setlocal
cd /d "%~dp0"
set PY=python
where py >nul 2>nul && set PY=py -3
%PY% omnis_generation.py %*
if errorlevel 1 pause
