@echo off
REM Reinicia el servidor instalado (por ejemplo, despues de cambiar config.json). Ejecutar como ADMINISTRADOR.
net session >nul 2>&1
if errorlevel 1 (
  echo  *** Clic derecho y "Ejecutar como administrador" ***
  pause
  exit /b 1
)
schtasks /End /TN "PartesCeiba" >nul 2>&1
timeout /t 3 /nobreak >nul
schtasks /Run /TN "PartesCeiba"
echo Servidor reiniciado.
pause
