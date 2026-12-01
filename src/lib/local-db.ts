// Base de datos LOCAL de cada PC (IndexedDB del navegador).
// Todo se guarda acá primero: la app funciona 100% sin internet.
// Los registros con dirty=true quedan "pendientes" hasta que haya internet
// y el motor de sincronización los mande al servidor.

export interface QrLocal {
  deviceId: string
  deviceKey: string
  appUrl: string
  link: string
  createdAt: string
  printCount: number
  lastPrintedAt: string | null
  updatedAt: string
  dirty: number // 1 = cambio pendiente de sincronizar
}

const DB_NOMBRE = 'generador-qr-local'
const TIENDA = 'qrs'
const META = 'meta'

let dbPromise: Promise<IDBDatabase> | null = null

function abrirDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((res, rej) => {
    const req = indexedDB.open(DB_NOMBRE, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      const s = db.createObjectStore(TIENDA, { keyPath: 'deviceId' })
      s.createIndex('deviceKey', 'deviceKey', { unique: true })
      s.createIndex('link', 'link', { unique: true })
      s.createIndex('dirty', 'dirty')
      db.createObjectStore(META, { keyPath: 'k' })
    }
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
  return dbPromise
}

function p<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}

export async function localObtener(deviceId: string): Promise<QrLocal | undefined> {
  const db = await abrirDB()
  return p(db.transaction(TIENDA).objectStore(TIENDA).get(deviceId))
}

async function porIndice(indice: string, valor: string): Promise<QrLocal | undefined> {
  const db = await abrirDB()
  return p(db.transaction(TIENDA).objectStore(TIENDA).index(indice).get(valor))
}

export const localPorClave = (k: string) => porIndice('deviceKey', k)
export const localPorLink = (l: string) => porIndice('link', l)

// Alta de un QR nuevo (siempre marcado pendiente de sincronizar).
export async function localAgregar(rec: QrLocal): Promise<void> {
  const db = await abrirDB()
  await p(db.transaction(TIENDA, 'readwrite').objectStore(TIENDA).add(rec))
}

export async function localGuardar(rec: QrLocal): Promise<void> {
  const db = await abrirDB()
  await p(db.transaction(TIENDA, 'readwrite').objectStore(TIENDA).put(rec))
}

export async function localEliminar(deviceId: string): Promise<void> {
  const db = await abrirDB()
  await p(db.transaction(TIENDA, 'readwrite').objectStore(TIENDA).delete(deviceId))
}

export async function localContar(): Promise<number> {
  const db = await abrirDB()
  return p(db.transaction(TIENDA).objectStore(TIENDA).count())
}

export async function localContarPendientes(): Promise<number> {
  const db = await abrirDB()
  return p(db.transaction(TIENDA).objectStore(TIENDA).index('dirty').count(1))
}

export async function localPendientes(): Promise<QrLocal[]> {
  const db = await abrirDB()
  return p(db.transaction(TIENDA).objectStore(TIENDA).index('dirty').getAll(1))
}

export async function localListar(busqueda?: string): Promise<QrLocal[]> {
  const db = await abrirDB()
  const todos = await p<QrLocal[]>(db.transaction(TIENDA).objectStore(TIENDA).getAll())
  todos.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  if (!busqueda) return todos
  const q = busqueda.toLowerCase()
  return todos.filter((r) => r.deviceId.toLowerCase().includes(q))
}

export async function localCursor(): Promise<number> {
  const db = await abrirDB()
  const reg = await p<{ k: string; v: number } | undefined>(
    db.transaction(META).objectStore(META).get('cursor'),
  )
  return reg ? reg.v : 0
}

export async function localSetCursor(cursor: number): Promise<void> {
  const db = await abrirDB()
  await p(
    db
      .transaction(META, 'readwrite')
      .objectStore(META)
      .put({ k: 'cursor', v: cursor }),
  )
}

export function ahoraIso(): string {
  return new Date().toISOString()
}

export function maxIso(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}
