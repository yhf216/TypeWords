param([int]$Count = 3, [string]$Output = '.local\startup-after.json')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$application = Join-Path $root '.local\desktop\TypeWords.Desktop.exe'
function Measure-Launch {
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = New-Object System.Diagnostics.ProcessStartInfo
    $process.StartInfo.FileName = $application
    $process.StartInfo.Arguments = '--ensure-server'
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.CreateNoWindow = $true
    $timer = [Diagnostics.Stopwatch]::StartNew()
    try {
        $null = $process.Start()
        if (-not $process.WaitForExit(40000)) { throw 'Startup timed out.' }
        if ($process.ExitCode -ne 0) { throw 'Startup failed. See .local\logs\desktop-error.log.' }
        return $timer.ElapsedMilliseconds
    } finally { $process.Dispose() }
}
$null = Measure-Launch
$measurements = @()
foreach ($kind in @('warm','cold')) {
    for ($trial = 1; $trial -le $Count; $trial++) {
        if ($kind -eq 'cold') { & (Join-Path $root 'Stop-TypeWords.ps1') | Out-Null }
        $row = [pscustomobject]@{Kind=$kind; Trial=$trial; Milliseconds=(Measure-Launch)}
        $measurements += $row
        Write-Output $row
    }
}
$destination = if ([IO.Path]::IsPathRooted($Output)) { $Output } else { Join-Path $root $Output }
[IO.File]::WriteAllText($destination, ($measurements | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
