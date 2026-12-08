@echo off
cd /d "%~dp0.."
py pipeline\lancer.py --commune 01053
if errorlevel 9009 python pipeline\lancer.py --commune 01053
pause
