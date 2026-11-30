param([switch]$ListVoices)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
if (-not $ListVoices) { $request = [Console]::In.ReadToEnd() | ConvertFrom-Json }
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name.StartsWith('en') })
    if (-not $voices.Count) { throw 'No local English speech voice is installed.' }
    if ($ListVoices) {
        $items = @($voices | ForEach-Object { @{name=$_.VoiceInfo.Name; lang=$_.VoiceInfo.Culture.Name} })
        [Console]::Out.Write((ConvertTo-Json -InputObject $items -Compress))
        return
    }
    $selected = $voices | Where-Object { $_.VoiceInfo.Name -eq [string]$request.voice } | Select-Object -First 1
    if ($request.voice -and -not $selected) { throw 'The selected English voice is not installed.' }
    if (-not $selected) { $selected = $voices | Where-Object { $_.VoiceInfo.Culture.Name -eq [string]$request.lang } | Select-Object -First 1 }
    if (-not $selected) { $selected = $voices[0] }
    $synth.SelectVoice($selected.VoiceInfo.Name)
    $synth.SetOutputToWaveFile([string]$request.output)
    $synth.Speak([string]$request.text)
} finally { $synth.Dispose() }
