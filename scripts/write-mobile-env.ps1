# Writes mobile/.env with this machine's LAN IP so a phone on the same Wi-Fi can reach the backend.
# Usage: powershell -File scripts/write-mobile-env.ps1 [-Port 4000] [-EasProjectId <id>]
# The file is untracked. Restart Expo after running this.
param(
  [int]$Port = 4000,
  [string]$EasProjectId = ''
)

$ErrorActionPreference = 'Stop'

# Prefer the adapter that owns the default route; skip virtual adapters (Docker, WSL, Hyper-V, VPN).
$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
  Sort-Object -Property RouteMetric | Select-Object -First 1
$ip = $null
if ($route) {
  $ip = Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $route.InterfaceIndex -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress
}
if (-not $ip) {
  Write-Error 'Could not find a LAN IPv4 address. Connect to Wi-Fi or set EXPO_PUBLIC_API_URL in mobile/.env by hand.'
}

$envPath = Join-Path $PSScriptRoot '..\mobile\.env'
$lines = @(
  "EXPO_PUBLIC_API_URL=http://${ip}:$Port",
  "EXPO_PUBLIC_WS_URL=http://${ip}:$Port",
  "EXPO_PUBLIC_EAS_PROJECT_ID=$EasProjectId"
)
Set-Content -Path $envPath -Value $lines -Encoding ascii
Write-Host "Wrote $envPath" -ForegroundColor Green
$lines | ForEach-Object { Write-Host "  $_" }
Write-Host 'The backend must listen on all interfaces and CORS_ORIGIN is not used by native apps. Run scripts/allow-firewall.ps1 (elevated) once if the phone cannot connect.'
