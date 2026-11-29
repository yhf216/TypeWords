$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name.StartsWith('en') })
    if (-not $voices.Count) { throw 'No local English speech voice is installed.' }
    $synth.SelectVoice($voices[0].VoiceInfo.Name)
    $synth.SetOutputToWaveFile([string]$request.output)
    $synth.Speak([string]$request.text)
} finally { $synth.Dispose() }
