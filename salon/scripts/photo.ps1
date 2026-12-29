param([string]$In = '', [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not $In) {
  Add-Type -AssemblyName System.Windows.Forms
  $top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen' }
  $top.Show(); $top.Activate()
  $pick = New-Object System.Windows.Forms.OpenFileDialog -Property @{ Title = 'Photo de profil'; Filter = 'Images|*.jpg;*.jpeg;*.png;*.bmp;*.gif' }
  $answer = $pick.ShowDialog($top)
  $top.Close()
  if ($answer -ne 'OK') { 'CANCEL'; exit 0 }
  $In = $pick.FileName
}
$size = 96
$photo = [System.Drawing.Image]::FromFile($In)
try {
  # Une photo de telephone peut etre couchee : on suit son orientation.
  if ($photo.PropertyIdList -contains 274) {
    switch ($photo.GetPropertyItem(274).Value[0]) { 3 { $photo.RotateFlip('Rotate180FlipNone') } 6 { $photo.RotateFlip('Rotate90FlipNone') } 8 { $photo.RotateFlip('Rotate270FlipNone') } }
  }
  $side = [Math]::Min($photo.Width, $photo.Height)
  $from = New-Object System.Drawing.Rectangle ([int](($photo.Width - $side) / 2)), ([int](($photo.Height - $side) / 2)), $side, $side
  $small = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($small)
  $g.Clear([System.Drawing.Color]::White)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($photo, (New-Object System.Drawing.Rectangle 0, 0, $size, $size), $from, 'Pixel')
  $g.Dispose()
  $jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
  $with = New-Object System.Drawing.Imaging.EncoderParameters 1
  $with.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]85)
  $small.Save($Out, $jpeg, $with)
  $small.Dispose()
} finally { $photo.Dispose() }
'OK'
