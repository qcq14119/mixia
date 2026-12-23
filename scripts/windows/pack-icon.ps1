# Compile a multi-resolution Windows resource. Keep the designer's source ICO unchanged.
param([Parameter(Mandatory=$true)][string]$Source, [Parameter(Mandatory=$true)][string]$Output)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore,WindowsBase
$decoder = [Windows.Media.Imaging.IconBitmapDecoder]::new(
    [Uri]::new($Source), [Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,
    [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
$frame = $decoder.Frames | Sort-Object PixelWidth -Descending | Select-Object -First 1
$width = $frame.PixelWidth
$height = $frame.PixelHeight
$rgba = [Windows.Media.Imaging.FormatConvertedBitmap]::new($frame, [Windows.Media.PixelFormats]::Bgra32, $null, 0)
$pixels = [byte[]]::new($width * $height * 4)
$rgba.CopyPixels($pixels, $width * 4, 0)
# Fit the visible mark to about 95% of the system icon slot, ignoring faint alpha noise.
$x0 = $width; $y0 = $height; $x1 = $y1 = -1
for ($y = 0; $y -lt $height; $y++) {
    for ($x = 0; $x -lt $width; $x++) {
        if ($pixels[4 * ($y * $width + $x) + 3] -le 32) { continue }
        $x0 = [Math]::Min($x, $x0); $x1 = [Math]::Max($x, $x1)
        $y0 = [Math]::Min($y, $y0); $y1 = [Math]::Max($y, $y1)
    }
}
if ($x1 -lt 0 -or $width -ne $height) { throw 'Expected a nonempty square ICO frame' }
$side = [int][Math]::Min([double]$width, [Math]::Ceiling([Math]::Max($x1-$x0+1,$y1-$y0+1) / 0.95))
$left = [Math]::Max(0, [Math]::Min($width-$side, [int](($x1+$x0+1-$side)/2)))
$top = [Math]::Max(0, [Math]::Min($height-$side, [int](($y1+$y0+1-$side)/2)))
$slot = [Windows.Media.Imaging.CroppedBitmap]::new($frame, [Windows.Int32Rect]::new($left,$top,$side,$side))
$sizes = @(16,20,24,32,40,48,64,72,96,128,256)
$writer = [IO.BinaryWriter]::new([IO.File]::Create($Output))
try {
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    foreach ($size in $sizes) {
        $scale = [Windows.Media.ScaleTransform]::new($size/$side, $size/$side)
        $tile = [Windows.Media.Imaging.TransformedBitmap]::new($slot, $scale)
        if ($tile.PixelWidth -ne $size -or $tile.PixelHeight -ne $size) { throw 'Incorrect ICO dimensions' }
        $png = [Windows.Media.Imaging.PngBitmapEncoder]::new()
        $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($tile))
        $buffer = [IO.MemoryStream]::new()
        try {
            $png.Save($buffer)
            $writer.Write([byte]($size % 256)); $writer.Write([byte]($size % 256))
            $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]32)
            $writer.Write([uint32]$buffer.Length); $writer.Write([uint32]$offset)
            $index = $writer.BaseStream.Position
            $writer.BaseStream.Position = $offset
            $writer.Write($buffer.ToArray())
            $offset += $buffer.Length
            $writer.BaseStream.Position = $index
        } finally { $buffer.Dispose() }
    }
} finally { $writer.Dispose() }
