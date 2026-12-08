@echo off
REM Para el servidor y quita el arranque automatico y la regla del Firewall. Ejecutar como ADMINISTRADOR.
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo  *** Hay que ejecutar este archivo como ADMINISTRADOR ***
  echo  Haz clic derecho sobre el archivo y elige "Ejecutar como administrador".
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\desinstalar.ps1"
pause
