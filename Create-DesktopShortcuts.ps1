$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$application = Join-Path $PSScriptRoot '.local\desktop\TypeWords.Desktop.exe'
if (-not (Test-Path -LiteralPath $application)) { & (Join-Path $PSScriptRoot 'Build-TypeWordsDesktop.ps1') }
$startLink = $shell.CreateShortcut((Join-Path $desktop 'TypeWords.lnk'))
$startLink.TargetPath = $application
$startLink.Arguments = ''
$startLink.WorkingDirectory = $PSScriptRoot
$startLink.IconLocation = (Join-Path $PSScriptRoot 'public\typewords-desktop.ico') + ',0'
$startLink.Description = 'Open TypeWords vocabulary practice'
$startLink.Save()
$oldStopPath = Join-Path $desktop 'TypeWords - Stop.lnk'
if (Test-Path -LiteralPath $oldStopPath) {
    $oldStopLink = $shell.CreateShortcut($oldStopPath)
    $expectedScript = Join-Path $PSScriptRoot 'Stop-TypeWords.vbs'
    if ($oldStopLink.TargetPath -eq $wscript -and $oldStopLink.Arguments -eq ('"' + $expectedScript + '"')) {
        Remove-Item -LiteralPath $oldStopPath
    }
}
Write-Output "Created one TypeWords desktop shortcut with the application icon on $desktop"
