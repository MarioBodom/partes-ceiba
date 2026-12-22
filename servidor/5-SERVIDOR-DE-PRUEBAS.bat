@echo off
REM Arranca esta carpeta como servidor DE PRUEBAS en el puerto 8086, a la vez que el de verdad y sin tocarlo.
REM Hay que ejecutarlo como ADMINISTRADOR (para abrir el puerto en el Firewall) desde una copia de la carpeta,
REM por ejemplo C:\PartesCeiba-pruebas. Al cerrar la ventana se para.
title Partes de Mantenimiento - PRUEBAS (puerto 8086)
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo  *** Clic derecho sobre el archivo y "Ejecutar como administrador" ***
  echo.
  pause
  exit /b 1
)
cd /d "%~dp0"
set "REAL=C:\PartesCeiba"
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=%REAL%\node\node.exe"
if not exist "%NODE%" set "NODE=node"
netsh advfirewall firewall delete rule name="Partes Ceiba pruebas" >nul 2>&1
netsh advfirewall firewall add rule name="Partes Ceiba pruebas" dir=in action=allow protocol=TCP localport=8086,8088 >nul
echo Servidor DE PRUEBAS en el puerto 8086. El de verdad (8085) sigue igual. Pulsa Ctrl+C para pararlo.
echo.
"%NODE%" --no-warnings "%~dp0scripts\pruebas.js" "%REAL%"
netsh advfirewall firewall delete rule name="Partes Ceiba pruebas" >nul 2>&1
echo.
echo El servidor de pruebas se ha parado.
pause
