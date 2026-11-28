$ErrorActionPreference = 'Stop'
$pidFile = Join-Path $PSScriptRoot '.local\server.pid'
if (-not (Test-Path -LiteralPath $pidFile)) { Write-Output 'TypeWords is already stopped.'; exit 0 }
$serverId = [int]([IO.File]::ReadAllText($pidFile).Trim())
$process = Get-CimInstance Win32_Process -Filter "ProcessId = $serverId" -ErrorAction SilentlyContinue
if ($process) {
    $entry = Join-Path $PSScriptRoot '.output\server\index.mjs'
    if ($process.Name -ne 'node.exe' -or -not $process.CommandLine.Contains($entry)) {
        throw 'The saved process ID belongs to another application. It has been left running.'
    }
    Stop-Process -Id $serverId -Force
}
Remove-Item -LiteralPath $pidFile
Write-Output 'TypeWords server stopped. Your learning data has been kept.'
