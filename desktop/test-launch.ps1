$p = Start-Process -FilePath '.\Sonora.exe' -WindowStyle Normal -PassThru
Write-Output ("Launched PID: " + $p.Id)
Start-Sleep -Seconds 10
$proc = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
if ($proc) {
    Write-Output ("STILL RUNNING: PID " + $proc.Id)
} else {
    Write-Output "EXITED after launch"
}
