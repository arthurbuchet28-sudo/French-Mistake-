@echo off
cd /d "%~dp0.."
py pipeline\lancer.py --servir
if errorlevel 9009 python pipeline\lancer.py --servir
pause
