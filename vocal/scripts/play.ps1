param([string]$File)
$ErrorActionPreference = 'Stop'
$p = New-Object System.Media.SoundPlayer $File
$p.PlaySync()
