@echo off
setlocal
cd /d "%~dp0"
title GestePilot - Installation
echo ==================================================
echo   GestePilot - Installation
echo ==================================================
echo.

call :chercher_python
if defined PYVER goto python_ok

echo Python 3.12 ou plus recent est introuvable sur cet ordinateur.
echo.
choice /C ON /M "Voulez-vous installer Python 3.12 maintenant (O = oui, N = non)"
if errorlevel 2 goto sans_python
echo.
echo Installation de Python 3.12 avec winget...
winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
if errorlevel 1 (
    echo.
    echo L'installation automatique a echoue.
    echo Installez Python 3.12 depuis https://www.python.org/downloads/
    echo en cochant "Add python.exe to PATH", puis relancez INSTALLER.bat.
    goto fin_erreur
)
call :chercher_python
if defined PYVER goto python_ok
echo.
echo Python vient d'etre installe.
echo Fermez cette fenetre puis relancez INSTALLER.bat pour continuer.
goto fin_erreur

:python_ok
echo Python %PYVER% trouve.
echo.

if exist ".venv\Scripts\python.exe" (
    echo Environnement virtuel deja present.
) else (
    echo Creation de l'environnement virtuel .venv ...
    py -%PYVER% -m venv .venv
    if errorlevel 1 (
        echo ERREUR : impossible de creer l'environnement virtuel.
        goto fin_erreur
    )
)

echo.
echo Installation des bibliotheques (cela peut prendre quelques minutes)...
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
    echo.
    echo ERREUR : l'installation des bibliotheques a echoue.
    echo Verifiez votre connexion Internet puis relancez INSTALLER.bat.
    goto fin_erreur
)

echo.
".venv\Scripts\python.exe" main.py --telecharger-modele
if errorlevel 1 (
    echo.
    echo ERREUR : le telechargement du modele a echoue.
    echo Verifiez votre connexion Internet puis relancez INSTALLER.bat.
    goto fin_erreur
)

echo.
echo ==================================================
echo   Installation terminee
echo ==================================================
echo.
echo Double-cliquez sur LANCER.bat pour demarrer GestePilot,
echo ou sur TEST_CAMERA.bat pour verifier la detection de la main.
echo.
pause
exit /b 0

:sans_python
echo.
echo Installation annulee : Python est necessaire.
goto fin_erreur

:fin_erreur
echo.
pause
exit /b 1

:chercher_python
set "PYVER="
py -3.13 --version >nul 2>&1
if not errorlevel 1 (
    set "PYVER=3.13"
    exit /b 0
)
py -3.12 --version >nul 2>&1
if not errorlevel 1 (
    set "PYVER=3.12"
    exit /b 0
)
exit /b 0
