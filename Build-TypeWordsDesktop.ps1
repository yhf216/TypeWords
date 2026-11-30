param([string]$OutputDirectory = '.local\desktop')
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$config = Get-Content -LiteralPath (Join-Path $root 'desktop\webview2.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$package = Join-Path $root ('.local\downloads\microsoft.web.webview2.' + $config.version + '.nupkg')
$sdk = Join-Path $root ('.local\tooling\webview2-' + $config.version)
$target = [IO.Path]::GetFullPath((Join-Path $root $OutputDirectory))
if (-not $target.StartsWith((Join-Path $root '.local') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'The build output must stay inside .local.' }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'The Windows .NET Framework C# compiler is required.' }
New-Item -ItemType Directory -Path (Split-Path $package),$target -Force | Out-Null
if (-not (Test-Path -LiteralPath $package)) { Invoke-WebRequest -UseBasicParsing -Uri $config.url -OutFile $package }
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $config.sha256) { throw 'WebView2 SDK checksum mismatch.' }
if (-not (Test-Path -LiteralPath (Join-Path $sdk 'lib\net462\Microsoft.Web.WebView2.Core.dll'))) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($package,$sdk)
}
$libraries = Join-Path $sdk 'lib\net462'
Copy-Item -LiteralPath (Join-Path $libraries 'Microsoft.Web.WebView2.Core.dll'),(Join-Path $libraries 'Microsoft.Web.WebView2.WinForms.dll'),(Join-Path $sdk 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $target -Force
$compilerArgs = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',('/out:' + (Join-Path $target 'TypeWords.Desktop.exe')),('/win32icon:' + (Join-Path $root 'public\typewords-desktop.ico')),'/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll',('/r:' + (Join-Path $libraries 'Microsoft.Web.WebView2.Core.dll')),('/r:' + (Join-Path $libraries 'Microsoft.Web.WebView2.WinForms.dll')),(Join-Path $root 'desktop\TypeWords.Desktop.cs'))
$compilerArgs += '/win32manifest:' + (Join-Path $root 'desktop\app.manifest')
& $compiler @compilerArgs
if ($LASTEXITCODE -ne 0) { throw 'Desktop compilation failed.' }
Copy-Item -LiteralPath (Join-Path $root 'desktop\TypeWords.Desktop.exe.config') -Destination $target -Force
Write-Output ('Built ' + (Join-Path $target 'TypeWords.Desktop.exe'))
