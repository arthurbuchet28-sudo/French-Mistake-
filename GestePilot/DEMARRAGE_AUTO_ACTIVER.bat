@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\pythonw.exe" (
    echo GestePilot n'est pas encore installe.
    echo Double-cliquez d'abord sur INSTALLER.bat
    echo.
    pause
    exit /b 1
)
set "GP_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d = $env:GP_DIR.TrimEnd('\'); $lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'GestePilot.lnk'; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath = Join-Path $d '.venv\Scripts\pythonw.exe'; $s.Arguments = 'main.py'; $s.WorkingDirectory = $d; $s.Description = 'GestePilot'; $s.Save()"
if errorlevel 1 (
    echo ERREUR : impossible de creer le raccourci de demarrage.
) else (
    echo GestePilot demarrera automatiquement a l'ouverture de votre session Windows.
)
echo.
pause
