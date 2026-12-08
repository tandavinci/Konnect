# Run this script as Administrator to allow mobile devices to connect
# Right-click PowerShell -> Run as Administrator, then run this script

Write-Host "Adding firewall rules for Konnect development..." -ForegroundColor Cyan

netsh advfirewall firewall add rule name="Konnect Backend (4000)" dir=in action=allow protocol=TCP localport=4000
netsh advfirewall firewall add rule name="Konnect Expo Metro (8082)" dir=in action=allow protocol=TCP localport=8082
netsh advfirewall firewall add rule name="Konnect Expo Metro (8081)" dir=in action=allow protocol=TCP localport=8081
netsh advfirewall firewall add rule name="Konnect Expo Metro (19000-19006)" dir=in action=allow protocol=TCP localport=19000-19006

Write-Host ""
Write-Host "Done! Firewall rules added." -ForegroundColor Green
Write-Host "Your phone should now be able to connect to Expo Go and the backend." -ForegroundColor Green
Write-Host ""
Write-Host "To remove these rules later, run:" -ForegroundColor Yellow
Write-Host '  netsh advfirewall firewall delete rule name="Konnect Backend (4000)"'
Write-Host '  netsh advfirewall firewall delete rule name="Konnect Expo Metro (8082)"'
Write-Host '  netsh advfirewall firewall delete rule name="Konnect Expo Metro (8081)"'
Write-Host '  netsh advfirewall firewall delete rule name="Konnect Expo Metro (19000-19006)"'

