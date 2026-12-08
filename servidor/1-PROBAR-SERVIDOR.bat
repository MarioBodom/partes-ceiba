@echo off
title Partes de Mantenimiento - servidor
cd /d "%~dp0"
echo Arrancando el servidor de partes... (cierra esta ventana para pararlo)
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" --no-warnings "%~dp0server.js"
echo.
echo El servidor se ha parado. Revisa el mensaje de arriba.
pause
