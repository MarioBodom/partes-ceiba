@echo off
title Partes - prueba de avisos a iPhone
cd /d "%~dp0"
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
echo Comprobando si este equipo llega al servicio de avisos de Apple...
"%NODE%" --no-warnings "%~dp0scripts\probar-apple.js"
pause
