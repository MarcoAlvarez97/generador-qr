// Lógica compartida (cliente y servidor) para validar y armar los datos del QR.

export interface QrParts {
  appUrl: string
  deviceId: string
  deviceKey: string
  link: string
}

export interface QrRecord {
  id: string
  deviceId: string
  appUrl: string
  link: string
  createdAt: string
  printCount: number
  lastPrintedAt: string | null
}

const KEY_RE = /^[0-9a-f]{32}$/

export function esClaveValida(k: string): boolean {
  return KEY_RE.test(k.trim().toLowerCase())
}

// Valida y normaliza la dirección base de la app (sin el hash).
export function normalizarAppUrl(raw: string): string {
  const v = raw.trim()
  if (!v) throw new Error('Falta la dirección de la app.')
  let u: URL
  try {
    u = new URL(v)
  } catch {
    throw new Error('La dirección de la app no es válida.')
  }
  if (u.protocol !== 'https:') {
    throw new Error('La dirección de la app tiene que empezar con https://')
  }
  if (u.hostname.toLowerCase().includes('tu-app')) {
    throw new Error('Falta poner la dirección real de tu app (en el programa del controlador, URL_APP).')
  }
  return u.origin + u.pathname + u.search
}

function validarId(raw: string): string {
  const v = raw.trim()
  if (!v) throw new Error('Al enlace le falta el ID del equipo.')
  if (v.length > 100) throw new Error('El ID del equipo es demasiado largo.')
  return v
}

function validarClave(raw: string): string {
  // Se valida el formato sin importar mayúsculas, pero se conserva la clave
  // EXACTAMENTE como la emite el controlador (el QR tiene que coincidir con él).
  const v = raw.trim()
  if (!KEY_RE.test(v.toLowerCase())) throw new Error('La clave del equipo tiene que tener 32 letras y números.')
  return v
}

export function armarLink(appUrl: string, deviceId: string, deviceKey: string): string {
  return appUrl + '#id=' + encodeURIComponent(deviceId) + '&k=' + deviceKey
}

// Datos sueltos (pestaña "Armarlo a mano") -> partes validadas.
export function armarDesdeCampos(url: string, id: string, clave: string): QrParts {
  const appUrl = normalizarAppUrl(url)
  const deviceId = validarId(id)
  const deviceKey = validarClave(clave)
  return { appUrl, deviceId, deviceKey, link: armarLink(appUrl, deviceId, deviceKey) }
}

// Enlace completo pegado desde el Monitor Serie -> partes validadas.
export function parsearEnlace(raw: string): QrParts {
  const v = raw.trim()
  if (!v) throw new Error('Pegá el enlace del Monitor Serie.')
  let u: URL
  try {
    u = new URL(v)
  } catch {
    throw new Error('El enlace no es válido.')
  }
  if (u.protocol !== 'https:') {
    throw new Error('La dirección de la app tiene que empezar con https://')
  }
  if (u.hostname.toLowerCase().includes('tu-app')) {
    throw new Error('Falta poner la dirección real de tu app (en el programa del controlador, URL_APP).')
  }
  const p = new URLSearchParams(u.hash.replace(/^#/, ''))
  const id = p.get('id')
  const k = p.get('k')
  if (!id) throw new Error('Al enlace le falta el ID del equipo.')
  if (!k || !KEY_RE.test(k.toLowerCase())) {
    throw new Error('Al enlace le falta la clave del equipo (32 letras y números).')
  }
  const deviceId = validarId(id)
  const deviceKey = validarClave(k)
  const appUrl = u.origin + u.pathname + u.search
  return { appUrl, deviceId, deviceKey, link: armarLink(appUrl, deviceId, deviceKey) }
}
