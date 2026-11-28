$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$startLink = $shell.CreateShortcut((Join-Path $desktop 'TypeWords.lnk'))
$startLink.TargetPath = $wscript
$startLink.Arguments = '"' + (Join-Path $PSScriptRoot 'Launch-TypeWords.vbs') + '"'
$startLink.WorkingDirectory = $PSScriptRoot
$startLink.IconLocation = (Join-Path $PSScriptRoot 'public\typewords-desktop.ico') + ',0'
$startLink.Description = 'Start TypeWords and open the vocabulary practice app'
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
