Add-Type -AssemblyName System.Drawing

# Nebula — иконка приложения: тёмная «капсула» с мягким свечением и монограммой N.
$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.Clear([System.Drawing.Color]::Transparent)

$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$r = 58
$shape = New-Object System.Drawing.Drawing2D.GraphicsPath
$shape.AddArc(0, 0, $r * 2, $r * 2, 180, 90)
$shape.AddArc($size - $r * 2, 0, $r * 2, $r * 2, 270, 90)
$shape.AddArc($size - $r * 2, $size - $r * 2, $r * 2, $r * 2, 0, 90)
$shape.AddArc(0, $size - $r * 2, $r * 2, $r * 2, 90, 90)
$shape.CloseFigure()

$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $rect,
  [System.Drawing.Color]::FromArgb(255, 31, 36, 58),
  [System.Drawing.Color]::FromArgb(255, 10, 12, 18),
  128.0
)
$g.FillPath($bg, $shape)

# Свечение внутри плитки.
$g.SetClip($shape)
for ($i = 0; $i -lt 7; $i++) {
  $alpha = 10 - $i
  if ($alpha -lt 2) { $alpha = 2 }
  $glow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($alpha, 124, 134, 245))
  $inset = 12 * $i
  $g.FillEllipse($glow, 26 - $inset, 18 - $inset, 170 + $inset * 2, 150 + $inset * 2)
  $glow.Dispose()
}
$g.ResetClip()

# Тонкая светлая кромка.
$border = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(72, 146, 154, 255), 2)
$g.DrawPath($border, $shape)
$border.Dispose()

# Монограмма N с лёгким градиентом.
$nPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$nPath.AddLine(82, 181, 82, 75)
$nPath.AddLine(82, 75, 174, 181)
$nPath.AddLine(174, 181, 174, 75)

$glyphBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Rectangle(76, 68, 108, 120)),
  [System.Drawing.Color]::FromArgb(255, 210, 216, 255),
  [System.Drawing.Color]::FromArgb(255, 139, 151, 255),
  90.0
)
$glyphPen = New-Object System.Drawing.Pen($glyphBrush, 17)
$glyphPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$glyphPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$glyphPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

# Тень под монограммой.
$shadowPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(90, 0, 0, 0), 19)
$shadowPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$shadowPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$shadowPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$shadowMatrix = New-Object System.Drawing.Drawing2D.Matrix
$shadowMatrix.Translate(0, 3)
$shadowPath = $nPath.Clone()
$shadowPath.Transform($shadowMatrix)
$g.DrawPath($shadowPen, $shadowPath)

$g.DrawPath($glyphPen, $nPath)

# Маленькая звезда — намёк на название.
$starBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 214, 219, 255))
$g.FillEllipse($starBrush, 186, 47, 7, 7)
$g.FillEllipse($starBrush, 199, 63, 4, 4)
$starBrush.Dispose()

$shadowPath.Dispose()
$shadowMatrix.Dispose()
$shadowPen.Dispose()
$glyphPen.Dispose()
$glyphBrush.Dispose()
$nPath.Dispose()
$bg.Dispose()
$shape.Dispose()
$g.Dispose()

$dir = Join-Path $PSScriptRoot 'assets'
if (!(Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$bmp.Save((Join-Path $dir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output 'icon.png created'
