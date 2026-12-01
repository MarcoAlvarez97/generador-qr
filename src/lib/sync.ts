// Motor de sincronización: cuando hay internet, manda los cambios pendientes
// de esta PC al servidor y baja lo que otras PCs generaron. Es automático:
// se dispara al abrir la app, al volver la conexión, al enfocar la ventana
// y cada 60 segundos. Si no hay internet, no hace nada y todo queda guardado.
'use client'

import {
  localContarPendientes,
  localCursor,
  localEliminar,
  localGuardar,
  localObtener,
  localPendientes,
  localPorClave,
  localPorLink,
  localSetCursor,
  maxIso,
  type QrLocal,
} from '@/lib/local-db'

export type EstadoSync = 'al-dia' | 'pendiente' | 'sincronizando' | 'sin-conexion'

export interface RegistroServidor {
  deviceId: string
  deviceKey: string
  appUrl: string
  link: string
  createdAt: string
  printCount: number
  lastPrintedAt: string | null
  updatedAt: string
}

export interface ResultadoSync {
  subidos: number
  bajados: number
  errores: string[]
}

type Oyente = (estado: EstadoSync, pendientes: number) => void

const oyentes = new Set<Oyente>()
let enCurso = false
let estadoActual: EstadoSync = 'al-dia'
let pendientesActuales = 0

export function suscribirSync(oyente: Oyente): () => void {
  oyentes.add(oyente)
  oyente(estadoActual, pendientesActuales)
  return () => {
    oyentes.delete(oyente)
  }
}

function avisar(estado: EstadoSync, pendientes: number) {
  estadoActual = estado
  pendientesActuales = pendientes
  oyentes.forEach((fn) => fn(estado, pendientes))
}

export async function contarPendientes(): Promise<number> {
  const n = await localContarPendientes()
  pendientesActuales = n
  if (estadoActual !== 'sincronizando' && estadoActual !== 'sin-conexion') {
    avisar(n > 0 ? 'pendiente' : 'al-dia', n)
  }
  return n
}

// Registro del servidor -> versión local (fusión: nunca se pierde una impresión).
async function adoptarServidor(srv: RegistroServidor, avisarAdopcion: (msg: string) => void) {
  // Si esta PC tenía guardado en local un dato de OTRA PC con la misma clave o el
  // mismo enlace (generado sin internet y que nunca llegó al servidor), se descarta:
  // el registro del servidor manda y ya trae sumados los contadores de impresión.
  const porClave = await localPorClave(srv.deviceKey)
  const porLink = await localPorLink(srv.link)
  const chocados = new Set<string>()
  if (porClave && porClave.deviceId !== srv.deviceId) chocados.add(porClave.deviceId)
  if (porLink && porLink.deviceId !== srv.deviceId) chocados.add(porLink.deviceId)
  for (const id of chocados) {
    await localEliminar(id)
    avisarAdopcion(
      'El equipo "' +
        id +
        '" de esta PC usaba la misma clave o el mismo enlace que "' +
        srv.deviceId +
        '", que ya estaba registrado en el servidor: se adoptó el registro existente para no duplicar datos.',
    )
  }
  const local = await localObtener(srv.deviceId)
  if (local) {
    const cambioDeDato =
      local.dirty === 1 &&
      (local.deviceKey !== srv.deviceKey || local.link !== srv.link)
    const fusion: QrLocal = {
      deviceId: srv.deviceId,
      deviceKey: srv.deviceKey,
      appUrl: srv.appUrl,
      link: srv.link,
      createdAt: local.createdAt < srv.createdAt ? local.createdAt : srv.createdAt,
      printCount: Math.max(local.printCount || 0, srv.printCount || 0),
      lastPrintedAt: maxIso(local.lastPrintedAt, srv.lastPrintedAt),
      updatedAt: srv.updatedAt,
      dirty: 0,
    }
    await localGuardar(fusion)
    if (cambioDeDato) {
      avisarAdopcion(
        'El equipo "' +
          srv.deviceId +
          '" ya estaba registrado (en esta u otra PC) con otra clave: se adoptó el registro existente para no duplicar datos.',
      )
    }
  } else {
    await localGuardar({
      deviceId: srv.deviceId,
      deviceKey: srv.deviceKey,
      appUrl: srv.appUrl,
      link: srv.link,
      createdAt: srv.createdAt,
      printCount: srv.printCount || 0,
      lastPrintedAt: srv.lastPrintedAt,
      updatedAt: srv.updatedAt,
      dirty: 0,
    })
  }
}

export async function sincronizar(
  avisarAdopcion?: (msg: string) => void,
): Promise<ResultadoSync | null> {
  if (enCurso) return null
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    avisar('sin-conexion', pendientesActuales)
    return null
  }
  enCurso = true
  avisar('sincronizando', pendientesActuales)
  const resultado: ResultadoSync = { subidos: 0, bajados: 0, errores: [] }
  try {
    const pendientes = await localPendientes()
    const cursor = await localCursor()
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cursor,
        cambios: pendientes.map((r) => ({
          deviceId: r.deviceId,
          deviceKey: r.deviceKey,
          appUrl: r.appUrl,
          link: r.link,
          createdAt: r.createdAt,
          printCount: r.printCount,
          lastPrintedAt: r.lastPrintedAt,
          updatedAt: r.updatedAt,
        })),
      }),
    })
    if (!res.ok) throw new Error('El servidor respondió ' + res.status)
    const data = (await res.json()) as {
      cursor: number
      registros: RegistroServidor[]
      aceptados: string[]
      errores: { deviceId: string; mensaje: string }[]
    }

    // Bajar: todo lo que esta PC no tenía (generado en otras PCs).
    for (const srv of data.registros) {
      await adoptarServidor(srv, avisarAdopcion || (() => {}))
      resultado.bajados++
    }
    // Los cambios aceptados por el servidor ya no están pendientes.
    for (const deviceId of data.aceptados) {
      const local = await localObtener(deviceId)
      if (local && local.dirty === 1) {
        await localGuardar({ ...local, dirty: 0 })
        resultado.subidos++
      }
    }
    for (const err of data.errores) {
      resultado.errores.push(err.deviceId + ': ' + err.mensaje)
    }
    await localSetCursor(data.cursor)
    await contarPendientes()
    return resultado
  } catch {
    // Sin conexión o servidor inaccesible: queda todo guardado como pendiente.
    const n = await localContarPendientes()
    avisar('sin-conexion', n)
    return null
  } finally {
    enCurso = false
    const n = await localContarPendientes()
    avisar(n > 0 ? 'pendiente' : 'al-dia', n)
  }
}

// Revisa si un dato nuevo choca con algo ya guardado LOCALMENTE
// (control de unicidad que funciona también sin internet).
export async function buscarDuplicadoLocal(
  deviceId: string,
  deviceKey: string,
  link: string,
): Promise<QrLocal | null> {
  const porId = await localObtener(deviceId)
  if (porId) return porId
  const porClave = await localPorClave(deviceKey)
  if (porClave) return porClave
  const porLink = await localPorLink(link)
  return porLink
}
