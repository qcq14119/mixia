// Decode only known raster formats, then discard the original bytes and metadata.
export async function makeAvatar(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('图片超过 5 MB，请换一张小一些的图片')
  const signature = Array.from(new Uint8Array(await file.slice(0, 12).arrayBuffer()))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const type = signature.startsWith('89504e470d0a1a0a')
    ? 'image/png'
    : signature.startsWith('ffd8ff')
      ? 'image/jpeg'
      : /^52494646.{8}57454250/.test(signature)
        ? 'image/webp'
        : signature.startsWith('00000100')
          ? 'image/x-icon'
          : ''
  if (!type) throw new Error('请选择 PNG、JPG、WebP 或 ICO 图片')
  const url = URL.createObjectURL(file.slice(0, file.size, type))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h) throw new Error()
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error()
    ctx.imageSmoothingQuality = 'high'
    // Preserve the whole logo, including transparent margins.
    const scale = size / Math.max(w, h)
    ctx.drawImage(image, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale)
    return canvas.toDataURL('image/png')
  } catch {
    throw new Error('图片无法读取，请换一张图片')
  } finally {
    URL.revokeObjectURL(url)
  }
}
