# Messages prives : ECDH P-256, puis AES-256-CBC et HMAC-SHA256 (chiffrer, puis signer).
# La cle secrete reste sur ce PC, protegee par le compte Windows (DPAPI).
# Entree et sortie en JSON, tout le texte en base64.
param([Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security, System.Core
$ask = [Console]::In.ReadToEnd() | ConvertFrom-Json
$file = Join-Path $Dir 'cle-privee.bin'
$scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
$blob = [System.Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob
if (Test-Path -LiteralPath $file) {
  $raw = [System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file), $null, $scope)
  $key = [System.Security.Cryptography.CngKey]::Import($raw, $blob)
} else {
  $how = New-Object System.Security.Cryptography.CngKeyCreationParameters
  $how.ExportPolicy = [System.Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
  $key = [System.Security.Cryptography.CngKey]::Create([System.Security.Cryptography.CngAlgorithm]::ECDiffieHellmanP256, [NullString]::Value, $how)
  [IO.File]::WriteAllBytes($file, [System.Security.Cryptography.ProtectedData]::Protect($key.Export($blob), $null, $scope))
}
$me = New-Object System.Security.Cryptography.ECDiffieHellmanCng $key
$me.KeyDerivationFunction = [System.Security.Cryptography.ECDiffieHellmanKeyDerivationFunction]::Hash
$me.HashAlgorithm = [System.Security.Cryptography.CngAlgorithm]::Sha256
$mine = [Convert]::ToBase64String($me.PublicKey.ToByteArray())

function Get-Mac([byte[]]$k, [byte[]]$data) { $h = New-Object System.Security.Cryptography.HMACSHA256 (, $k); try { , $h.ComputeHash($data) } finally { $h.Dispose() } }
function Get-Keys([string]$peer) {
  $pub = [System.Security.Cryptography.ECDiffieHellmanCngPublicKey]::FromByteArray([Convert]::FromBase64String($peer), [System.Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
  $k = $me.DeriveKeyMaterial($pub)
  $ascii = [Text.Encoding]::ASCII
  @{ enc = (Get-Mac $k $ascii.GetBytes('salon enc')); mac = (Get-Mac $k $ascii.GetBytes('salon mac')) }
}
# Qui ecrit a qui fait partie de la signature : un message ne peut pas etre renvoye dans l'autre sens.
function Get-Tag($keys, [string]$from, [string]$to, [byte[]]$body) { , (Get-Mac $keys.mac ([Text.Encoding]::ASCII.GetBytes("v1|$from|$to|") + $body)) }

# Les photos : meme chiffrement, avec une signature a part pour qu'une photo ne passe pas pour un message.
# Seuls des noms de fichiers sont donnes, toujours dans le dossier du module.
function Get-Place([string]$name) { if ($name -notmatch '^[a-z0-9-]{1,80}\.(jpg|wav|txt|bin)$') { throw 'nom' }; Join-Path $Dir $name }
function Get-FileTag($keys, [string]$from, [string]$to, [byte[]]$all, [int]$length) {
  $h = New-Object System.Security.Cryptography.HMACSHA256 (, $keys.mac)
  try {
    $start = [Text.Encoding]::ASCII.GetBytes("v1-photo|$from|$to|")
    $null = $h.TransformBlock($start, 0, $start.Length, $null, 0)
    $null = $h.TransformFinalBlock($all, 0, $length)
    , $h.Hash
  } finally { $h.Dispose() }
}

$out = @{ key = $mine }
if ($ask.sealFiles) {
  foreach ($f in $ask.sealFiles) {
    $in = Get-Place $f.in
    try {
      $keys = Get-Keys $f.peer
      $aes = [System.Security.Cryptography.Aes]::Create()
      $aes.Key = $keys.enc
      $aes.GenerateIV()
      $plain = [IO.File]::ReadAllBytes($in)
      $body = $aes.CreateEncryptor().TransformFinalBlock($plain, 0, $plain.Length)
      $all = New-Object byte[] (16 + $body.Length + 32)
      [Buffer]::BlockCopy($aes.IV, 0, $all, 0, 16)
      [Buffer]::BlockCopy($body, 0, $all, 16, $body.Length)
      [Buffer]::BlockCopy((Get-FileTag $keys $mine $f.peer $all (16 + $body.Length)), 0, $all, 16 + $body.Length, 32)
      [IO.File]::WriteAllBytes((Get-Place $f.out), $all)
    } finally { Remove-Item -LiteralPath $in -Force -ErrorAction SilentlyContinue }
  }
}
if ($ask.openFile) {
  $f = $ask.openFile
  $in = Get-Place $f.in
  try {
    $keys = Get-Keys $f.peer
    $all = [IO.File]::ReadAllBytes($in)
    if ($all.Length -lt 64) { throw 'court' }
    $length = $all.Length - 32
    $from, $to = if ($f.mine) { $mine, $f.peer } else { $f.peer, $mine }
    $tag = Get-FileTag $keys $from $to $all $length
    $diff = 0
    for ($i = 0; $i -lt 32; $i++) { $diff = $diff -bor ($tag[$i] -bxor $all[$length + $i]) }
    if ($diff -ne 0) { throw 'signature' }
    $aes = [System.Security.Cryptography.Aes]::Create()
    $aes.Key = $keys.enc
    $aes.IV = [byte[]]$all[0..15]
    [IO.File]::WriteAllBytes((Get-Place $f.out), $aes.CreateDecryptor().TransformFinalBlock($all, 16, $length - 16))
    if (-not $f.keep) { Remove-Item -LiteralPath $in -Force -ErrorAction SilentlyContinue }
  } catch { Remove-Item -LiteralPath $in -Force -ErrorAction SilentlyContinue; throw }
}
# L'historique : un seul fichier, protege par le compte Windows comme la cle.
if ($ask.history) {
  $past = Join-Path $Dir 'historique.bin'
  if ($ask.history.save) {
    $new = "$past.nouveau"
    [IO.File]::WriteAllBytes($new, [System.Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($ask.history.save), $null, $scope))
    if (Test-Path -LiteralPath $past) { [IO.File]::Replace($new, $past, [NullString]::Value) } else { [IO.File]::Move($new, $past) }
    # Les photos et vocaux gardes, toujours chiffres : 300 Mo au plus, les plus recents.
    $sum = 0
    Get-ChildItem -LiteralPath $Dir -Filter 'garde-*.bin' | Sort-Object LastWriteTime -Descending | ForEach-Object { $sum += $_.Length; if ($sum -gt 300MB) { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue } }
  } else {
    $out.history = ''
    if (Test-Path -LiteralPath $past) {
      try { $out.history = [Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($past), $null, $scope)) }
      catch { Move-Item -LiteralPath $past -Destination "$past.illisible" -Force }
    }
  }
}
if ($ask.seal) {
  $keys = Get-Keys $ask.seal.peer
  $aes = [System.Security.Cryptography.Aes]::Create()
  $aes.Key = $keys.enc
  $aes.GenerateIV()
  $plain = [Convert]::FromBase64String($ask.seal.text)
  [byte[]]$body = $aes.IV + $aes.CreateEncryptor().TransformFinalBlock($plain, 0, $plain.Length)
  $out.sealed = [Convert]::ToBase64String([byte[]]($body + (Get-Tag $keys $mine $ask.seal.peer $body)))
}
if ($ask.open) {
  $out.opened = @($ask.open | ForEach-Object {
    try {
      $keys = Get-Keys $_.peer
      $all = [Convert]::FromBase64String($_.sealed)
      if ($all.Length -lt 64) { throw 'court' }
      [byte[]]$body = $all[0..($all.Length - 33)]
      $from, $to = if ($_.mine) { $mine, $_.peer } else { $_.peer, $mine }
      $tag = Get-Tag $keys $from $to $body
      $diff = 0
      for ($i = 0; $i -lt 32; $i++) { $diff = $diff -bor ($tag[$i] -bxor $all[$all.Length - 32 + $i]) }
      if ($diff -ne 0) { throw 'signature' }
      $aes = [System.Security.Cryptography.Aes]::Create()
      $aes.Key = $keys.enc
      $aes.IV = [byte[]]$body[0..15]
      [Convert]::ToBase64String($aes.CreateDecryptor().TransformFinalBlock($body, 16, $body.Length - 16))
    } catch { '' }
  })
}
$out | ConvertTo-Json -Compress
