const { test } = require('node:test')
const assert = require('node:assert/strict')
const { fitCrop, moveCrop, resizeCrop, zoomCrop, maxZoom } = require('../../web/src/vault/coverGeometry.ts')

const { selectCoverKey } = require('../../web/src/vault/coverStore.ts')

test('所有页面共用封面，恢复默认后不再回退到旧页面的封面', () => {
  assert.equal(selectCoverKey([]), undefined)
  const keys = ['project-1', 'platform-2']
  assert.equal(selectCoverKey(keys), 'project-1')
  for (const key of ['platforms-0', 'projects-0', 'group-0', 'global']) {
    keys.push(key)
    assert.equal(selectCoverKey(keys), key)
  }
})

const equal = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b)
const image = { width: 1600, height: 900 }

test('封面兼容旧版上下位置，横幅宽高比改变后只显示已选区域', () => {
  const initial = fitCrop(image, 8, undefined, 75)
  assert.deepEqual(initial, { x: 0, y: 525, width: 1600, height: 200 })
  assert.deepEqual(fitCrop(image, 8, initial), initial)
  assert.deepEqual(fitCrop(image, 3, initial), { x: 500, y: 525, width: 600, height: 200 })
  const wide = fitCrop({ width: 3000, height: 150 }, 8)
  assert.deepEqual(wide, { x: 900, y: 0, width: 1200, height: 150 })
})

test('封面缩放居中，平移到边缘时不露出空白', () => {
  const full = fitCrop(image, 8)
  const focus = zoomCrop(image, full, 2)
  assert.deepEqual(focus, { x: 400, y: 400, width: 800, height: 100 })
  assert.deepEqual(moveCrop(image, focus, 9000, -1000), { ...focus, x: 800, y: 0 })
  equal(zoomCrop(image, focus, 999).width, image.width / maxZoom)
  assert.deepEqual(zoomCrop(image, focus, 0), full)
})

test('拖动八个裁剪控制点时固定对侧，保持比例并限制在原图内', () => {
  for (const photo of [image, { width: 400, height: 1200 }, { width: 3100, height: 150 }]) {
    for (const ratio of [2.85, 7.8, 10]) {
      const full = fitCrop(photo, ratio)
      const base = zoomCrop(photo, full, 2)
      for (const handle of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) {
        const ax = handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5
        const ay = handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5
        for (const dx of [-5000, 30, 5000]) {
          for (const dy of [-5000, -15, 5000]) {
            const r = resizeCrop(photo, base, handle, dx, dy)
            equal(r.width / r.height, ratio)
            equal(r.x + ax * r.width, base.x + ax * base.width)
            equal(r.y + ay * r.height, base.y + ay * base.height)
            assert.ok(r.x >= -1e-6 && r.y >= -1e-6 && r.width >= full.width / maxZoom - 1e-6)
            assert.ok(r.x + r.width <= photo.width + 1e-6 && r.y + r.height <= photo.height + 1e-6)
          }
        }
      }
    }
  }
})
