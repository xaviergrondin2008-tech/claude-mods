# Photo privee. Sans -Open : choisir une image, en faire une copie JPEG et une miniature (sans position ni autres infos cachees).
# Avec -View : une copie assez legere pour l'afficher en grand dans l'appli.
# Avec -Open : ranger une photo recue dans Telechargements et l'ouvrir.
param([Parameter(Mandatory)][string]$Dir, [string]$In = '', [string]$Open = '', [string]$View = '', [string]$To = '')
$ErrorActionPreference = 'Stop'
if ($Open) {
  $from = Join-Path $Dir ([IO.Path]::GetFileName($Open))
  $bytes = [IO.File]::ReadAllBytes($from)
  try { if ($bytes.Length -lt 4 -or $bytes[0] -ne 0xFF -or $bytes[1] -ne 0xD8 -or $bytes[2] -ne 0xFF) { throw 'pas une photo' } }
  finally { Remove-Item -LiteralPath $from -Force }
  $where = if ($To) { $To } else { (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path }
  $stem = 'photo-privee-' + (Get-Date -Format 'yyyy-MM-dd-HHmmss')
  $path = Join-Path $where "$stem.jpg"
  for ($n = 2; Test-Path -LiteralPath $path; $n++) { $path = Join-Path $where "$stem-$n.jpg" }
  [IO.File]::WriteAllBytes($path, $bytes)
  if (-not $To) { Start-Process -FilePath $path }
  'OK'
  exit 0
}
Add-Type -AssemblyName System.Drawing
if (-not $In -and -not $View) {
  Add-Type -AssemblyName System.Windows.Forms
  $top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
  $top.Show(); $top.Activate()
  $pick = New-Object System.Windows.Forms.OpenFileDialog -Property @{ Title = 'Photo a envoyer'; Filter = 'Images|*.jpg;*.jpeg;*.png;*.bmp;*.gif' }
  $answer = $pick.ShowDialog($top)
  $top.Close()
  if ($answer -ne 'OK') { 'CANCEL'; exit 0 }
  $In = $pick.FileName
}
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
function Save-Copy($photo, [int]$side, [int]$max, [string]$out) {
  $quality = 84
  while ($true) {
    $k = [Math]::Min([double]1, [double]$side / [Math]::Max($photo.Width, $photo.Height))
    $w = [Math]::Max(1, [int]($photo.Width * $k)); $h = [Math]::Max(1, [int]($photo.Height * $k))
    $copy = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($copy)
    $g.Clear([System.Drawing.Color]::White)
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.PixelOffsetMode = 'HighQuality'
    $g.DrawImage($photo, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), 0, 0, $photo.Width, $photo.Height, 'Pixel')
    $g.Dispose()
    $with = New-Object System.Drawing.Imaging.EncoderParameters 1
    $with.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$quality)
    $mem = New-Object IO.MemoryStream
    $copy.Save($mem, $codec, $with)
    $copy.Dispose()
    if ($mem.Length -le $max) { [IO.File]::WriteAllBytes($out, $mem.ToArray()); return "${w}x${h}" }
    # Trop lourd : moins de details, puis plus petit.
    if ($quality -gt 50) { $quality -= 12 } else { $side = [int]($side * 0.8) }
    if ($side -lt 40) { throw 'image trop lourde' }
  }
}
if ($View) {
  $from = Join-Path $Dir ([IO.Path]::GetFileName($View))
  try {
    $bytes = [IO.File]::ReadAllBytes($from)
    if ($bytes.Length -lt 4 -or $bytes[0] -ne 0xFF -or $bytes[1] -ne 0xD8 -or $bytes[2] -ne 0xFF) { throw 'pas une photo' }
    $photo = [System.Drawing.Image]::FromStream((New-Object IO.MemoryStream (, $bytes)))
    try { "OK $(Save-Copy $photo 1600 92000 (Join-Path $Dir 'vue.jpg'))" } finally { $photo.Dispose() }
  } finally { Remove-Item -LiteralPath $from -Force -ErrorAction SilentlyContinue }
  exit 0
}
$photo = [System.Drawing.Image]::FromFile($In)
try {
  if ($photo.PropertyIdList -contains 274) {
    switch ($photo.GetPropertyItem(274).Value[0]) { 3 { $photo.RotateFlip('Rotate180FlipNone') } 6 { $photo.RotateFlip('Rotate90FlipNone') } 8 { $photo.RotateFlip('Rotate270FlipNone') } }
  }
  $null = Save-Copy $photo 2000 3000000 (Join-Path $Dir 'envoi-photo.jpg')
  $size = Save-Copy $photo 360 14000 (Join-Path $Dir 'envoi-mini.jpg')
} finally { $photo.Dispose() }
"OK $size"
