param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$baseUrl = 'http://localhost:5567'
$stateDir = Join-Path $root '.local'
$logDir = Join-Path $stateDir 'logs'
$pidFile = Join-Path $stateDir 'server.pid'
$entry = Join-Path $root '.output\server\index.mjs'
$mutex = New-Object System.Threading.Mutex($false, 'Local\TypeWords-5567')
$locked = $false

function Test-TypeWordsReady {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/words" -TimeoutSec 3
        return ($response.StatusCode -eq 200 -and $response.Content -match 'Type Words' -and $response.Content -match '/_nuxt/')
    } catch {
        return $false
    }
}

function Open-TypeWords {
    $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
    if (-not (Test-Path -LiteralPath $edge)) {
        $edge = Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'
    }
    if (-not (Test-Path -LiteralPath $edge)) {
        throw 'Microsoft Edge is required for the dedicated TypeWords data profile.'
    }
    $profile = Join-Path $stateDir 'browser-profile'
    $arguments = @('--no-first-run', '--no-default-browser-check', ('--user-data-dir="{0}"' -f $profile), "--app=$baseUrl/words")
    Start-Process -FilePath $edge -ArgumentList $arguments
}

try {
    try { $locked = $mutex.WaitOne(60000) } catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'Another TypeWords launch is still running. Please try again shortly.' }
    if (-not (Test-Path -LiteralPath $entry)) { throw 'The production build is missing. See LOCAL-DEPLOYMENT.txt.' }
    $nodePath = Join-Path ([IO.File]::ReadAllText((Join-Path $stateDir 'runtime-path.txt')).Trim()) 'node.exe'
    if (-not (Test-Path -LiteralPath $nodePath)) { throw 'The portable Node.js runtime is missing.' }
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null

    if (-not (Test-TypeWordsReady)) {
        $listener = Get-NetTCPConnection -LocalPort 5567 -State Listen -ErrorAction SilentlyContinue
        if ($listener) { throw 'Port 5567 is occupied by another application. Close it before starting TypeWords.' }
        $env:NODE_ENV = 'production'
        $env:HOST = '127.0.0.1'
        $env:PORT = '5567'
        $env:NITRO_HOST = '127.0.0.1'
        $env:NITRO_PORT = '5567'
        $server = Start-Process -FilePath $nodePath -ArgumentList ('"{0}"' -f $entry) -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'server.log') -RedirectStandardError (Join-Path $logDir 'server-error.log') -PassThru
        [IO.File]::WriteAllText($pidFile, [string]$server.Id)
        $deadline = [DateTime]::UtcNow.AddSeconds(60)
        while (-not (Test-TypeWordsReady)) {
            $server.Refresh()
            if ($server.HasExited) { throw 'TypeWords exited during startup. See .local\logs\server-error.log.' }
            if ([DateTime]::UtcNow -gt $deadline) { throw 'TypeWords did not become ready within 60 seconds. See .local\logs.' }
            Start-Sleep -Milliseconds 400
        }
    }
    if (-not $NoBrowser) { Open-TypeWords }
    Write-Output "TypeWords is ready at $baseUrl/words"
} catch {
    if ($NoBrowser) { throw }
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'TypeWords', 'OK', 'Error') | Out-Null
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
