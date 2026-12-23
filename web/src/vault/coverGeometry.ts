// All coordinates are in the decoded image, independent of screen DPI and editor size.
export type Size = { width: number; height: number }
export type Rect = Size & { x: number; y: number }
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export const maxZoom = 6

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

// A changed banner aspect ratio shows the central slice of the saved selection.
export function fitCrop(image: Size, ratio: number, saved?: Rect, position = 50): Rect {
  const box = saved || { ...image, x: 0, y: 0 }
  const width = Math.min(box.width, box.height * ratio)
  const height = width / ratio
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) * (saved ? 0.5 : position / 100),
    width,
    height,
  }
}

export function moveCrop(image: Size, crop: Rect, dx: number, dy: number): Rect {
  return {
    ...crop,
    x: clamp(crop.x + dx, 0, image.width - crop.width),
    y: clamp(crop.y + dy, 0, image.height - crop.height),
  }
}

export function zoomCrop(image: Size, crop: Rect, zoom: number): Rect {
  const ratio = crop.width / crop.height
  const full = fitCrop(image, ratio).width
  const width = full / clamp(zoom, 1, Math.max(maxZoom, full / crop.width))
  const height = width / ratio
  return moveCrop(
    image,
    { ...crop, width, height },
    (crop.width - width) / 2,
    (crop.height - height) / 2,
  )
}

// Keep the opposite corner or edge midpoint fixed while resizing in either direction.
export function resizeCrop(image: Size, crop: Rect, handle: Handle, dx: number, dy: number): Rect {
  const ratio = crop.width / crop.height
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const ax = crop.x + (crop.width * (1 - sx)) / 2
  const ay = crop.y + (crop.height * (1 - sy)) / 2
  const available = (anchor: number, size: number, sign: number) =>
    sign > 0 ? size - anchor : sign < 0 ? anchor : 2 * Math.min(anchor, size - anchor)
  const limit = Math.min(available(ax, image.width, sx), available(ay, image.height, sy) * ratio)
  const delta = (sx * dx + (sy * dy) / ratio) / (sx * sx + (sy * sy) / (ratio * ratio))
  const min = Math.min(crop.width, fitCrop(image, ratio).width / maxZoom)
  const width = clamp(crop.width + delta, min, limit)
  const height = width / ratio
  return { x: ax - (width * (1 - sx)) / 2, y: ay - (height * (1 - sy)) / 2, width, height }
}
