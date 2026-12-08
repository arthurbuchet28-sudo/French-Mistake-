@echo off
cd /d "%~dp0.."
py pipeline\lancer.py
if errorlevel 9009 python pipeline\lancer.py
pause
