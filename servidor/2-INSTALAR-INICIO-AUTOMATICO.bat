@echo off
REM Instala el servidor para que arranque solo al encender el PC (aunque nadie inicie sesion)
REM y abre el puerto en el Firewall de Windows. Hay que ejecutarlo como ADMINISTRADOR.
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo  *** Hay que ejecutar este archivo como ADMINISTRADOR ***
  echo  Haz clic derecho sobre el archivo y elige "Ejecutar como administrador".
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\instalar.ps1"
pause
