@echo off
powershell -NoProfile -ExecutionPolicy Bypass -Command "$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'GestePilot.lnk'; if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk; exit 0 } else { exit 2 }"
if errorlevel 2 (
    echo Le demarrage automatique n'etait pas active.
) else (
    echo Demarrage automatique desactive.
)
echo.
pause
