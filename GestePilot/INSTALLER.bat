@echo off
setlocal
cd /d "%~dp0"
title GestePilot - Installation
echo ==================================================
echo   GestePilot - Installation
echo ==================================================
echo.

call :chercher_python
set "PYCMD="
py -3.13 --version >nul 2>&1
if not errorlevel 1 (
    set "PYCMD=py -3.13"
    exit /b 0
)
py -3.12 --version >nul 2>&1
if not errorlevel 1 (
    set "PYCMD=py -3.12"
    exit /b 0
)
rem Python tout juste installe : pas encore dans le PATH de cette fenetre.
for %%V in (313 312) do (
    if not defined PYCMD if exist "%LOCALAPPDATA%\Programs\Python\Python%%V\python.exe" set "PYCMD="%LOCALAPPDATA%\Programs\Python\Python%%V\python.exe""
    if not defined PYCMD if exist "%ProgramFiles%\Python%%V\python.exe" set "PYCMD="%ProgramFiles%\Python%%V\python.exe""
)
exit /b 0
