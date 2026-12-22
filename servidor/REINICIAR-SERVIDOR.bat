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
REM Puerto que abre la descarga de la app en el navegador del movil (el del servidor + 2)
netsh advfirewall firewall delete rule name="Partes Ceiba descarga" >nul 2>&1
netsh advfirewall firewall add rule name="Partes Ceiba descarga" dir=in action=allow protocol=TCP localport=8087 >nul
schtasks /Run /TN "PartesCeiba"
echo Servidor reiniciado.
pause
