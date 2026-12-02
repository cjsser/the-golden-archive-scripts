param([Parameter(Mandatory=$true)][string]$TextFile, [Parameter(Mandatory=$true)][string]$WaveFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $installed = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name.StartsWith('en') })
    if ($installed.Count -eq 0) { throw 'No local English Windows speech voice is available.' }
    $selected = $installed | Where-Object { $_.VoiceInfo.Gender -eq 'Male' } | Select-Object -First 1
    if ($null -eq $selected) { $selected = $installed[0] }
    $synth.SelectVoice($selected.VoiceInfo.Name)
    $synth.Rate = -1
    $synth.Volume = 100
    $synth.SetOutputToWaveFile($WaveFile)
    $speechText = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
    # Expand the competition initials so English SAPI does not read FA as a word.
    $speechText = $speechText -creplace '\bFA\b', 'Football Association'
    $synth.Speak($speechText)
    Write-Output $selected.VoiceInfo.Name
} finally { $synth.Dispose() }
