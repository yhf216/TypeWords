param([switch]$NoBrowser, [switch]$Browser)

$ErrorActionPreference = 'Stop'
$application = Join-Path $PSScriptRoot '.local\desktop\TypeWords.Desktop.exe'
if (-not (Test-Path -LiteralPath $application)) { & (Join-Path $PSScriptRoot 'Build-TypeWordsDesktop.ps1') }
if ($NoBrowser -or $Browser) {
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = New-Object System.Diagnostics.ProcessStartInfo
    $process.StartInfo.FileName = $application
    $process.StartInfo.Arguments = '--ensure-server'
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.CreateNoWindow = $true
    try {
        $null = $process.Start()
        if (-not $process.WaitForExit(40000)) { throw 'The TypeWords server startup timed out.' }
        if ($process.ExitCode -ne 0) { throw 'The TypeWords server could not start. See .local\logs.' }
    } finally { $process.Dispose() }
    if ($Browser -and -not $NoBrowser) { Start-Process 'http://localhost:5567/words' }
    Write-Output 'TypeWords is ready at http://localhost:5567/words'
} else {
    Start-Process -FilePath $application
}
