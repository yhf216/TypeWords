$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$startLink = $shell.CreateShortcut((Join-Path $desktop 'TypeWords.lnk'))
$startLink.TargetPath = $wscript
$startLink.Arguments = '"' + (Join-Path $PSScriptRoot 'Launch-TypeWords.vbs') + '"'
$startLink.WorkingDirectory = $PSScriptRoot
$startLink.IconLocation = (Join-Path $PSScriptRoot 'public\favicon.ico') + ',0'
$startLink.Description = 'Start TypeWords and open the vocabulary practice app'
$startLink.Save()
$stopLink = $shell.CreateShortcut((Join-Path $desktop 'TypeWords - Stop.lnk'))
$stopLink.TargetPath = $wscript
$stopLink.Arguments = '"' + (Join-Path $PSScriptRoot 'Stop-TypeWords.vbs') + '"'
$stopLink.WorkingDirectory = $PSScriptRoot
$stopLink.IconLocation = (Join-Path $env:WINDIR 'System32\shell32.dll') + ',27'
$stopLink.Description = 'Stop the local TypeWords server and keep learning data'
$stopLink.Save()
Write-Output "Created TypeWords shortcuts on $desktop"
