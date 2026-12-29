# Vocal prive. -Rec <nom> : enregistre le micro (WAV 16 kHz mono) jusqu'au fichier <nom>.stop ou <nom>.annule, ou la limite.
# -Play <nom> : lit un vocal dechiffre puis l'efface ; <nom>.stop arrete la lecture.
# Seuls des noms de fichiers sont donnes, toujours dans le dossier du module.
param([Parameter(Mandatory)][string]$Dir, [string]$Rec = '', [string]$Play = '', [int]$Max = 120)
$ErrorActionPreference = 'Stop'
$name = if ($Rec) { $Rec } else { $Play }
if ($name -notmatch '^[a-z0-9-]{1,80}$') { throw 'nom' }
$base = Join-Path ([IO.Path]::GetFullPath($Dir)) $name
$wav = "$base.wav"
function Say([string]$text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
function Get-Pcm {
  $b = [IO.File]::ReadAllBytes($wav)
  $a = [Text.Encoding]::ASCII
  if ($b.Length -lt 46 -or $a.GetString($b, 0, 4) -ne 'RIFF' -or $a.GetString($b, 8, 8) -ne 'WAVEfmt ' -or [BitConverter]::ToInt16($b, 20) -ne 1) { throw 'pas un vocal' }
  , $b
}
try {
  if ($Play) {
    $bytes = Get-Pcm
    $seconds = [Math]::Min(150, ($bytes.Length - 44) / [Math]::Max(8000, [BitConverter]::ToInt32($bytes, 28)))
    $player = New-Object System.Media.SoundPlayer (New-Object IO.MemoryStream (, $bytes))
    $player.Load()
    $player.Play()
    Say 'PLAY'
    $t = [Diagnostics.Stopwatch]::StartNew()
    while ($t.Elapsed.TotalSeconds -lt $seconds + 0.2 -and -not (Test-Path -LiteralPath "$base.stop")) { Start-Sleep -Milliseconds 80 }
    $player.Stop()
    Say 'END'
    exit 0
  }
  Add-Type -Namespace Salon -Name Mci -MemberDefinition '[DllImport("winmm.dll", CharSet=CharSet.Unicode)] public static extern int mciSendStringW(string c, System.Text.StringBuilder r, int n, System.IntPtr h);'
  function Invoke-Mci([string]$c) { $code = [Salon.Mci]::mciSendStringW($c, $null, 0, [IntPtr]::Zero); if ($code -ne 0) { throw "micro indisponible (mci $code)" } }
  Invoke-Mci 'open new type waveaudio alias vocal'
  $sent = $false
  try {
    Invoke-Mci 'set vocal time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2'
    Invoke-Mci 'record vocal'
    Say 'REC'
    $t = [Diagnostics.Stopwatch]::StartNew()
    while ($t.Elapsed.TotalSeconds -lt $Max -and -not (Test-Path -LiteralPath "$base.stop") -and -not (Test-Path -LiteralPath "$base.annule")) { Start-Sleep -Milliseconds 80 }
    Invoke-Mci 'stop vocal'
    if (Test-Path -LiteralPath "$base.annule") { Say 'CANCEL' }
    elseif (-not (Test-Path -LiteralPath "$base.stop")) { Say 'LIMIT' }
    else { Invoke-Mci "save vocal `"$wav`""; $sent = $true }
  } finally { [void][Salon.Mci]::mciSendStringW('close vocal', $null, 0, [IntPtr]::Zero) }
  if ($sent) {
    # La forme de l'onde : 28 niveaux de 0 a 9.
    $b = Get-Pcm
    $n = [int](($b.Length - 44) / 2)
    $peaks = for ($i = 0; $i -lt 28; $i++) {
      $from = [int][Math]::Floor($n * $i / 28); $to = [int][Math]::Floor($n * ($i + 1) / 28)
      $step = [Math]::Max(1, [int](($to - $from) / 400)); $top = 0
      for ($k = $from; $k -lt $to; $k += $step) { $v = [Math]::Abs([int][BitConverter]::ToInt16($b, 44 + 2 * $k)); if ($v -gt $top) { $top = $v } }
      $top
    }
    $high = [Math]::Max(600, ($peaks | Measure-Object -Maximum).Maximum)
    Say ('DONE ' + [int][Math]::Max(1, [Math]::Ceiling($n / 16000)) + ' ' + (($peaks | ForEach-Object { [int][Math]::Floor([Math]::Sqrt($_ / $high) * 9) }) -join ''))
  }
} catch {
  if ($Rec) { Remove-Item -LiteralPath $wav -Force -ErrorAction SilentlyContinue }
  throw
} finally {
  if ($Play) { Remove-Item -LiteralPath $wav -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath "$base.stop", "$base.annule" -Force -ErrorAction SilentlyContinue
}
