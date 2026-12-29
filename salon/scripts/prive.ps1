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

$out = @{ key = $mine }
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
