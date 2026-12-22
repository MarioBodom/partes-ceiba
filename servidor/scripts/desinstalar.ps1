$tarea = 'PartesCeiba'
if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $tarea -Confirm:$false
  Write-Host 'Arranque automatico eliminado y servidor parado.' -ForegroundColor Green
} else {
  Write-Host 'El arranque automatico no estaba instalado.'
}
Get-NetFirewallRule -DisplayName 'Partes Ceiba','Partes Ceiba descarga' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host 'Regla del Firewall eliminada.'
Write-Host 'Los datos (carpeta datos) NO se han borrado.'
