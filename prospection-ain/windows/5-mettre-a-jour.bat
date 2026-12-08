@echo off
cd /d "%~dp0.."
py pipeline\lancer.py --maj
if errorlevel 9009 python pipeline\lancer.py --maj
pause
