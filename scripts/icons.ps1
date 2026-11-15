Add-Type -AssemblyName System.Drawing
$destination = Join-Path $PSScriptRoot '..\dist'
function Rounded-Path([single]$left,[single]$top,[single]$width,[single]$height,[single]$radius) {
  $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
  $diameter = $radius * 2
  $shape.AddArc($left,$top,$diameter,$diameter,180,90)
  $shape.AddArc(($left+$width-$diameter),$top,$diameter,$diameter,270,90)
  $shape.AddArc(($left+$width-$diameter),($top+$height-$diameter),$diameter,$diameter,0,90)
  $shape.AddArc($left,($top+$height-$diameter),$diameter,$diameter,90,90)
  $shape.CloseFigure()
  return ,$shape
}
foreach ($size in @(180,192,512)) {
  $bitmap = New-Object System.Drawing.Bitmap($size,$size)
  $canvas = [System.Drawing.Graphics]::FromImage($bitmap)
  $canvas.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $canvas.ScaleTransform(($size/512.0),($size/512.0))
  $canvas.Clear([System.Drawing.ColorTranslator]::FromHtml('#211a34'))
  $violet = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#a98af9'))
  $dark = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#211a34'))
  $gold = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#f1d68f'))
  $rounded = Rounded-Path 72 72 368 368 112
  $canvas.FillPath($violet,$rounded)
  $mask = New-Object System.Drawing.Drawing2D.GraphicsPath
  $mask.AddBezier(132,232,214,175,298,175,380,232)
  $mask.AddLine(380,232,354,324)
  $mask.AddBezier(354,324,289,370,223,370,158,324)
  $mask.CloseFigure()
  $canvas.FillPath($dark,$mask)
  $pen = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#f1d68f'),26)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $canvas.DrawLine($pen,181,267,230,279)
  $canvas.DrawLine($pen,282,279,331,267)
  $spark = [System.Drawing.PointF[]]@([System.Drawing.PointF]::new(364,103),[System.Drawing.PointF]::new(373,126),[System.Drawing.PointF]::new(397,135),[System.Drawing.PointF]::new(373,144),[System.Drawing.PointF]::new(364,167),[System.Drawing.PointF]::new(355,144),[System.Drawing.PointF]::new(331,135),[System.Drawing.PointF]::new(355,126))
  $canvas.FillPolygon($gold,$spark)
  $bitmap.Save((Join-Path $destination "icon-$size.png"),[System.Drawing.Imaging.ImageFormat]::Png)
  $pen.Dispose(); $rounded.Dispose(); $mask.Dispose(); $gold.Dispose(); $dark.Dispose(); $violet.Dispose(); $canvas.Dispose(); $bitmap.Dispose()
}
Write-Output 'Generated 180, 192 and 512 px app icons.'
