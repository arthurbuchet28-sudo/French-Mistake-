@echo off
cd /d "%~dp0"
title GestePilot - Test de la camera
if not exist ".venv\Scripts\python.exe" (
    echo GestePilot n'est pas encore installe.
    echo Double-cliquez d'abord sur INSTALLER.bat
    echo.
    pause
    exit /b 1
)
echo Lancement de GestePilot avec la fenetre camera.
echo Pour quitter : clic droit sur l'icone GestePilot (en bas a droite) puis Quitter.
echo.
".venv\Scripts\python.exe" main.py --camera
echo.
pause
