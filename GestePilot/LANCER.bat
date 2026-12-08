@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\pythonw.exe" (
    echo GestePilot n'est pas encore installe.
    echo Double-cliquez d'abord sur INSTALLER.bat
    echo.
    pause
    exit /b 1
)
start "" ".venv\Scripts\pythonw.exe" main.py
exit /b 0
