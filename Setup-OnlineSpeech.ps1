$ErrorActionPreference = 'Stop'
$environmentDir = Join-Path $PSScriptRoot '.local\online-tts-venv'
$interpreter = Join-Path $environmentDir 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $interpreter)) {
    & python -m venv $environmentDir
    if ($LASTEXITCODE -ne 0) { throw 'Python 3.10 or later is required to install online speech.' }
}
& $interpreter -m pip --isolated install --disable-pip-version-check --no-input --index-url https://pypi.org/simple -r (Join-Path $PSScriptRoot 'scripts\requirements-online-tts.txt')
if ($LASTEXITCODE -ne 0) { throw 'Online speech dependency installation failed.' }
Write-Output 'Online natural voices are ready. Enable them in Settings > Sound.'
