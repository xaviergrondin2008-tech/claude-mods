# Enregistre le micro par defaut en WAV 16 kHz mono, jusqu'au fichier d'arret ou a la limite.
param([string]$Out, [string]$Stop, [int]$Max = 120)
$ErrorActionPreference = 'Stop'
$Out = [IO.Path]::GetFullPath($Out)
Add-Type -Namespace Vocal -Name Mci -MemberDefinition '[DllImport("winmm.dll", CharSet=CharSet.Unicode)] public static extern int mciSendStringW(string c, System.Text.StringBuilder r, int n, System.IntPtr h);'
function Invoke-Mci([string]$c) {
  $code = [Vocal.Mci]::mciSendStringW($c, $null, 0, [IntPtr]::Zero)
  if ($code -ne 0) { throw "mci $code : $c" }
}
Invoke-Mci 'open new type waveaudio alias vocal'
try {
  Invoke-Mci 'set vocal time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2'
  Invoke-Mci 'record vocal'
  [Console]::Out.WriteLine('REC'); [Console]::Out.Flush()
  $t = [Diagnostics.Stopwatch]::StartNew()
  while ($t.Elapsed.TotalSeconds -lt $Max -and -not (Test-Path -LiteralPath $Stop)) { Start-Sleep -Milliseconds 100 }
  Invoke-Mci 'stop vocal'
  Invoke-Mci "save vocal `"$Out`""
  [Console]::Out.WriteLine('DONE ' + [int][Math]::Ceiling($t.Elapsed.TotalSeconds))
} finally { [void][Vocal.Mci]::mciSendStringW('close vocal', $null, 0, [IntPtr]::Zero) }
