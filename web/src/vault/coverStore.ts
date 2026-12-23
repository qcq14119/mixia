import type { Rect, Size } from './coverGeometry'

export type Cover = { file: File; y: number; image?: Size; crop?: Rect } | null

const globalKey = 'global'

// Older versions stored one image per page. Read just one, without duplicating the file.
export function selectCoverKey(keys: IDBValidKey[]) {
  const priority = [globalKey, 'group-0', 'projects-0', 'platforms-0']
  return priority.find((key) => keys.includes(key)) ?? keys[0]
}

export function accessCover(data?: Cover) {
  return new Promise<Cover>((resolve, reject) => {
    const request = indexedDB.open('account-manager-covers-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('covers')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('covers', data === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('covers')
      let result = data ?? null
      if (data !== undefined) {
        // Keep an explicit null on reset so the legacy fallback stays disabled.
        store.put(data, globalKey)
      } else {
        const keys = store.getAllKeys()
        keys.onsuccess = () => {
          const key = selectCoverKey(keys.result)
          if (key === undefined) return
          const item = store.get(key)
          item.onsuccess = () => {
            result = item.result
          }
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}
