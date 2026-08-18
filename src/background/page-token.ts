export async function readCurrentGhlAccessTokenInPage(): Promise<string | undefined> {
  function parse(value: unknown): unknown {
    if (typeof value !== 'string') return value
    try { return JSON.parse(value) } catch { return value }
  }

  function tokenFrom(value: unknown): string | undefined {
    const parsed = parse(value)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const manager = (parsed as { stsTokenManager?: unknown }).stsTokenManager
    if (typeof manager !== 'object' || manager === null) return undefined
    const token = (manager as { accessToken?: unknown }).accessToken
    return typeof token === 'string' && token.length > 20 ? token : undefined
  }

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('firebaseLocalStorageDb')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed.'))
  })

  try {
    const rows = await new Promise<Array<{ key?: string; value?: unknown }>>((resolve, reject) => {
      const request = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll()
      request.onsuccess = () => resolve(request.result as Array<{ key?: string; value?: unknown }>)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed.'))
    })

    for (const row of rows) {
      if (typeof row.key === 'string' && row.key.startsWith('firebase:authUser:')) {
        const token = tokenFrom(row.value)
        if (token) return token
      }
    }
    return undefined
  } finally {
    db.close()
  }
}
