@echo off
cd /d "%~dp0.."
echo Installation des modules Python necessaires...
py -m pip install -r pipeline\requirements.txt
if errorlevel 1 python -m pip install -r pipeline\requirements.txt
pause
