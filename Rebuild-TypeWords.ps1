$ErrorActionPreference = 'Stop'
$nodeDir = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '.local\runtime-path.txt')).Trim()
$env:PATH = "$nodeDir;$env:PATH"
$env:NODE_TLS_REJECT_UNAUTHORIZED = '1'
$env:NUXT_TELEMETRY_DISABLED = '1'
$env:GIT_CONFIG_COUNT = '1'
$env:GIT_CONFIG_KEY_0 = 'safe.directory'
$env:GIT_CONFIG_VALUE_0 = $PSScriptRoot.Replace('\', '/')
$pnpm = Join-Path $PSScriptRoot '.local\tooling\node_modules\pnpm\bin\pnpm.cjs'
Push-Location $PSScriptRoot
try {
    $desktopPath = Join-Path $PSScriptRoot '.local\desktop\TypeWords.Desktop.exe'
    $runningDesktop = Get-Process -Name 'TypeWords.Desktop' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $desktopPath }
    if ($runningDesktop) { throw 'Close the TypeWords desktop window before rebuilding.' }
    $ErrorActionPreference = 'Continue'
    & (Join-Path $nodeDir 'node.exe') $pnpm install --frozen-lockfile --store-dir .local/pnpm-store
    $toolExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($toolExit -ne 0) { throw 'Dependency installation failed.' }
    & (Join-Path $PSScriptRoot 'Stop-TypeWords.ps1')
    $ErrorActionPreference = 'Continue'
    & (Join-Path $nodeDir 'node.exe') $pnpm run build
    $toolExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($toolExit -ne 0) { throw 'The production build failed.' }
    & (Join-Path $PSScriptRoot 'Build-TypeWordsDesktop.ps1')
    Write-Output 'Build complete. Double-click the TypeWords desktop shortcut to start.'
} finally { Pop-Location }
