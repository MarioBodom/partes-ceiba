$ErrorActionPreference = 'Stop'
$dir  = Split-Path -Parent $PSScriptRoot
# Node: el de la carpeta node\ si existe; si no, el instalado en el equipo
$node = Join-Path $dir 'node\node.exe'
if (-not (Test-Path $node)) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) {
    Write-Host '*** No se encuentra Node.js en este equipo. Copia la carpeta "node" (node-portable.zip) dentro de esta carpeta.' -ForegroundColor Red
    exit 1
  }
  $node = $cmd.Source
}
$ErrorActionPreference = 'Continue'
& $node -e "require('node:sqlite')" 2>$null
$nodeOk = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $nodeOk) {
  $ver = & $node -v
  Write-Host "*** El Node.js de este equipo ($ver) es demasiado antiguo: hace falta 22.13 o superior." -ForegroundColor Red
  Write-Host '*** No lo actualices si lo usa la app de control horario: copia la carpeta "node" (node-portable.zip) dentro de esta carpeta.'
  exit 1
}
Write-Host "Node.js: $node ($(& $node -v))"
$srv  = Join-Path $dir 'server.js'
if (-not (Test-Path (Join-Path $dir 'config.json'))) { Copy-Item (Join-Path $dir 'config.ejemplo.json') (Join-Path $dir 'config.json') }
$conf = Get-Content (Join-Path $dir 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$puerto = [int]$conf.puerto
$tarea = 'PartesCeiba'

Write-Host ''
Write-Host "Instalando el servidor de partes desde: $dir"
Write-Host "Puerto: $puerto"

# 1) Comprobar que el puerto esta libre (si el servidor ya esta instalado, se para antes)
if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}
$ocupado = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue
if ($ocupado) {
  $p = Get-Process -Id $ocupado[0].OwningProcess -ErrorAction SilentlyContinue
  Write-Host ''
  Write-Host "*** El puerto $puerto ya lo usa otro programa: $($p.ProcessName) ***" -ForegroundColor Red
  Write-Host "Si es la ventana de prueba (1-PROBAR-SERVIDOR), cierrala y vuelve a ejecutar esto."
  Write-Host "Si es otra aplicacion (p. ej. la de control horario), cambia 'puerto' en config.json."
  exit 1
}

# 2) Regla del Firewall para que los moviles puedan conectarse (solo entrada TCP en ese puerto)
Get-NetFirewallRule -DisplayName 'Partes Ceiba' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName 'Partes Ceiba' -Direction Inbound -Protocol TCP -LocalPort $puerto -Action Allow -Profile Any | Out-Null
Write-Host "Firewall: abierto el puerto $puerto." -ForegroundColor Green

# 3) Tarea programada: arranca al encender el PC, sin limite de tiempo y se reinicia si falla
$accion   = New-ScheduledTaskAction -Execute $node -Argument "--no-warnings `"$srv`"" -WorkingDirectory $dir
$disparo  = New-ScheduledTaskTrigger -AtStartup
$ajustes  = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 `
              -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$usuario  = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $disparo -Settings $ajustes -Principal $usuario -Force | Out-Null
Start-ScheduledTask -TaskName $tarea
Start-Sleep -Seconds 3
Write-Host "Arranque automatico instalado y servidor en marcha." -ForegroundColor Green

# 4) Mostrar direcciones
$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -ExpandProperty IPAddress
Write-Host ''
Write-Host '=========================================================='
Write-Host ' Web del responsable (Joaquin), desde cualquier PC del hotel:'
foreach ($ip in $ips) { Write-Host "     http://$($ip):$puerto/responsable/" -ForegroundColor Cyan }
Write-Host ''
Write-Host ' Descarga de la app para los moviles (abrir en el movil):'
foreach ($ip in $ips) { Write-Host "     http://$($ip):$puerto/descargar/" -ForegroundColor Cyan }
Write-Host ''
Write-Host ' Direccion del servidor que hay que escribir en la app:'
foreach ($ip in $ips) { Write-Host "     $($ip):$puerto" -ForegroundColor Yellow }
Write-Host '=========================================================='
Write-Host ''
